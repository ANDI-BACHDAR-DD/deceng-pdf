import { PDFDict, PDFDocument, PDFNumber } from "pdf-lib";
import { findPictures, replacePicture, targetSize, type Bytes, type PdfPicture, type Recode } from "./images";
import { dropUnreachable, name } from "./pdf-objects";
import { resizePages, type PageResize } from "./resize";

/** Resolution in dots per inch and JPEG quality from 0 to 1. */
export interface Level {
  dpi: number;
  quality: number;
}

/**
 * From hardly visible to just readable. A search for a file size walks down this ladder and stops at the first step that fits.
 * Quality gives way before resolution: most oversized PDFs are scans, and letters survive JPEG artifacts better than missing dots.
 */
export const LADDER: readonly Level[] = [
  { dpi: 220, quality: 0.86 },
  { dpi: 180, quality: 0.78 },
  { dpi: 150, quality: 0.7 },
  { dpi: 135, quality: 0.6 },
  { dpi: 120, quality: 0.5 },
  { dpi: 108, quality: 0.42 },
  { dpi: 96, quality: 0.36 },
  { dpi: 84, quality: 0.3 },
  { dpi: 72, quality: 0.25 },
  { dpi: 60, quality: 0.22 },
];

export type Aim = { kind: "size"; bytes: number } | { kind: "level"; level: Level };

export interface CompressResult {
  bytes: Bytes;
  /** What the pictures went down to, or null when none had to be touched. */
  level: Level | null;
  pictures: number;
}

export interface PdfFacts {
  pages: number;
  /** Opens only with a password, or forbids changes. Its parts can't be taken apart. */
  encrypted: boolean;
  signed: boolean;
}

export async function inspectPdf(bytes: Uint8Array): Promise<PdfFacts> {
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const form = pdf.catalog.lookupMaybe(name("AcroForm"), PDFDict);
  const flags = form?.lookupMaybe(name("SigFlags"), PDFNumber)?.asNumber() ?? 0;
  return { pages: pdf.isEncrypted ? 0 : pdf.getPageCount(), encrypted: pdf.isEncrypted, signed: (flags & 1) === 1 };
}

const write = async (pdf: PDFDocument) => (await pdf.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false, objectsPerTick: Infinity })) as Bytes;

/**
 * Makes a PDF smaller and leaves its text as text. Leftovers are dropped, the structure is packed, and only then are pictures drawn again,
 * each at the resolution it really has on the page. For a file size, the size is worked out from the parts, so the PDF is written twice and
 * not once per try.
 */
export async function compressPdf(source: Uint8Array, aim: Aim, resize: PageResize, recode: Recode, onStep?: (done: number, total: number) => void): Promise<CompressResult> {
  const pdf = await PDFDocument.load(source, { updateMetadata: false });
  dropUnreachable(pdf.context);
  resizePages(pdf, resize);
  const packed = await write(pdf);
  if (aim.kind === "size" && packed.length <= aim.bytes) return { bytes: packed, level: null, pictures: 0 };

  const pictures = findPictures(pdf);
  const rest = packed.length - pictures.reduce((sum, picture) => sum + picture.size, 0);
  const levels = aim.kind === "level" ? [aim.level] : LADDER;
  const total = pictures.length;

  type Drawn = { picture: PdfPicture; jpeg: Bytes; size: { width: number; height: number } };
  async function draw(level: Level): Promise<{ drawn: Drawn[]; estimate: number }> {
    const drawn: Drawn[] = [];
    let estimate = rest;
    for (const [index, picture] of pictures.entries()) {
      onStep?.(index, total);
      let gain: Drawn | null = null;
      try {
        const size = targetSize(picture, level.dpi);
        const jpeg = await recode(picture.read(), size, level.quality);
        // A small saving is not worth another round of JPEG artifacts.
        if (jpeg.length < picture.size * 0.92) gain = { picture, jpeg, size };
      } catch {
        // A picture that can't be read stays the way it is.
      }
      if (gain) drawn.push(gain);
      estimate += gain ? gain.jpeg.length : picture.size;
    }
    return { drawn, estimate };
  }

  if (pictures.length === 0) return { bytes: packed, level: null, pictures: 0 };
  let choice = levels[levels.length - 1]!;
  let best: { drawn: Drawn[]; estimate: number } | null = null;
  if (aim.kind === "level") {
    best = await draw(choice);
  } else {
    // Halving the ladder: sizes fall from step to step, so four tries find the best of ten.
    let low = 0;
    let high = levels.length - 1;
    // Room for the few bytes by which the finished file can differ from the sum of its parts.
    const goal = aim.bytes * 0.99;
    while (low <= high) {
      const middle = (low + high) >> 1;
      const attempt = await draw(levels[middle]!);
      if (attempt.estimate <= goal) {
        best = attempt;
        choice = levels[middle]!;
        high = middle - 1;
      } else {
        if (middle === levels.length - 1 && !best) {
          best = attempt;
          choice = levels[middle]!;
        }
        low = middle + 1;
      }
    }
  }
  if (!best || best.drawn.length === 0) return { bytes: packed, level: null, pictures: 0 };
  for (const { picture, jpeg, size } of best.drawn) replacePicture(pdf.context, picture, jpeg, size);
  onStep?.(total, total);
  return { bytes: await write(pdf), level: choice, pictures: best.drawn.length };
}

/** The best step of the ladder for pages that become pictures, from the sizes of a few of them. */
export function chooseLevel(estimates: readonly number[], goal: number): number {
  const fits = estimates.findIndex((size) => size <= goal);
  return fits === -1 ? estimates.length - 1 : fits;
}

/** Evenly spread over the document, the first and the last page included. */
export function samplePages(total: number, count: number): number[] {
  if (total <= count) return Array.from({ length: total }, (_, index) => index + 1);
  return [...new Set(Array.from({ length: count }, (_, index) => 1 + Math.round((index * (total - 1)) / (count - 1))))];
}
