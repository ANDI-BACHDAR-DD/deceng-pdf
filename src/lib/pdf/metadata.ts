import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, type PDFObject } from "pdf-lib";
import { dropUnreachable, name } from "@/lib/compress/pdf-objects";
import { photoNotes, stripJpeg } from "@/lib/image/metadata";

type Bytes = Uint8Array<ArrayBuffer>;

export interface Finding {
  /** Where it was found, in words a reader knows. */
  label: string;
  value: string;
  /** Worth a second look: it can lead to a person or a place. */
  personal: boolean;
}

export interface Inspection {
  findings: Finding[];
  signed: boolean;
}

const INFO: Record<string, [label: string, personal: boolean]> = {
  Title: ["Title", false],
  Author: ["Author", true],
  Subject: ["Subject", false],
  Keywords: ["Keywords", false],
  Creator: ["Made with", false],
  Producer: ["Written by", false],
  CreationDate: ["Created", false],
  ModDate: ["Changed", false],
  Company: ["Company", true],
  Manager: ["Manager", true],
};

/** Tags of the second, hidden set of metadata, which many cleaners forget. */
const XMP: readonly [pattern: RegExp, label: string, personal: boolean][] = [
  [/<dc:creator>[\s\S]*?<rdf:li[^>]*>([^<]+)/i, "Author, hidden copy", true],
  [/<(?:xmp|xap):CreatorTool>([^<]+)/i, "Made with, hidden copy", false],
  [/xmpMM:DocumentID(?:="|>)([^"<]+)/i, "Tracking number of the document", false],
  [/photoshop:AuthorsPosition(?:="|>)([^"<]+)/i, "Position of the author", true],
];

/** Kinds of notes that people write. Form fields and links use the same slots for other things. */
const NOTES = new Set(["Text", "FreeText", "Highlight", "Underline", "StrikeOut", "Squiggly", "Line", "Square", "Circle", "Polygon", "PolyLine", "Ink", "Stamp", "Caret", "Popup", "FileAttachment"]);

/** D:20260203021400+07'00' as a date that people read. */
export function readableDate(value: string): string {
  const match = /^D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(value);
  if (!match) return value;
  const [, year, month = "01", day = "01", hour, minute] = match;
  return `${Number(day)} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(month) - 1] ?? month} ${year}${hour ? `, ${hour}:${minute ?? "00"}` : ""}`;
}

const textOf = (object: PDFObject | undefined): string => (object instanceof PDFString || object instanceof PDFHexString ? object.decodeText().trim() : object instanceof PDFName ? object.decodeText() : "");

function* notes(pdf: PDFDocument): Generator<PDFDict> {
  for (const page of pdf.getPages()) {
    const list = page.node.lookupMaybe(name("Annots"), PDFArray);
    for (let i = 0; i < (list?.size() ?? 0); i += 1) {
      const note = list!.lookup(i);
      if (note instanceof PDFDict && NOTES.has(textOf(note.lookup(name("Subtype"))))) yield note;
    }
  }
}

function* photos(pdf: PDFDocument): Generator<[Parameters<PDFDocument["context"]["assign"]>[0], PDFRawStream]> {
  for (const [ref, object] of pdf.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const filter = object.dict.lookup(name("Filter"));
    if (filter === name("DCTDecode") || (filter instanceof PDFArray && filter.size() === 1 && filter.lookup(0) === name("DCTDecode"))) yield [ref, object];
  }
}

function read(pdf: PDFDocument): Inspection {
  const { context, catalog } = pdf;
  const findings: Finding[] = [];
  const info = context.lookup(context.trailerInfo.Info);
  if (info instanceof PDFDict) {
    for (const [key, raw] of info.entries()) {
      const known = INFO[key.decodeText()];
      const value = textOf(context.lookup(raw));
      if (value) findings.push({ label: known?.[0] ?? key.decodeText(), value: /Date$/.test(key.decodeText()) ? readableDate(value) : value, personal: known?.[1] ?? false });
    }
  }

  const xmp = catalog.lookup(name("Metadata"));
  if (xmp instanceof PDFRawStream) {
    const text = new TextDecoder().decode(decodePDFRawStream(xmp).decode());
    const before = findings.length;
    for (const [pattern, label, personal] of XMP) {
      const value = pattern.exec(text)?.[1]?.trim();
      if (value) findings.push({ label, value, personal });
    }
    if (findings.length === before) findings.push({ label: "Hidden data block", value: "XMP", personal: false });
  }

  const people = new Set([...notes(pdf)].map((note) => textOf(note.lookup(name("T")))).filter(Boolean));
  if (people.size > 0) findings.push({ label: "Names in comments", value: [...people].join(", "), personal: true });

  let places = 0;
  let marked = 0;
  const cameras = new Set<string>();
  for (const [, photo] of photos(pdf)) {
    const found = photoNotes(photo.contents);
    if (!found) continue;
    marked += 1;
    if (found.gps) places += 1;
    if (found.camera) cameras.add(found.camera);
  }
  if (places > 0) findings.push({ label: "Places in photos", value: `GPS position in ${places} ${places === 1 ? "photo" : "photos"}`, personal: true });
  if (cameras.size > 0) findings.push({ label: "Cameras", value: [...cameras].join(", "), personal: true });
  else if (marked > 0 && places === 0) findings.push({ label: "Notes in photos", value: `${marked} ${marked === 1 ? "photo" : "photos"}`, personal: false });

  const flags = catalog.lookupMaybe(name("AcroForm"), PDFDict)?.lookup(name("SigFlags"))?.toString();
  return { findings, signed: flags !== undefined && (Number(flags) & 1) === 1 };
}

export async function inspectMetadata(source: Uint8Array): Promise<Inspection> {
  return read(await PDFDocument.load(source, { updateMetadata: false }));
}

/** Takes all of it out and looks again, so that "clean" is measured and not assumed. */
export async function cleanMetadata(source: Uint8Array): Promise<{ bytes: Bytes; left: Finding[] }> {
  const pdf = await PDFDocument.load(source, { updateMetadata: false });
  const { context } = pdf;
  context.trailerInfo.Info = undefined;
  context.trailerInfo.ID = undefined;
  for (const note of notes(pdf)) for (const key of ["T", "M", "CreationDate", "NM"]) note.delete(name(key));
  for (const [ref, photo] of photos(pdf)) {
    try {
      const plain = stripJpeg(photo.contents);
      if (plain.length < photo.contents.length) context.assign(ref, PDFRawStream.of(photo.dict, plain));
    } catch {
      // A damaged photo has no notes that anybody could read.
    }
  }
  for (const [, object] of context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFDict ? object : object instanceof PDFRawStream ? object.dict : null;
    // PieceInfo is where programs keep notes of their own, sometimes a whole second copy of a picture.
    for (const key of ["Metadata", "PieceInfo", "LastModified"]) dict?.delete(name(key));
  }
  dropUnreachable(context);
  const bytes = (await pdf.save({ updateFieldAppearances: false, addDefaultPage: false, objectsPerTick: Infinity })) as Bytes;
  return { bytes, left: (await inspectMetadata(bytes)).findings };
}
