import { unzlibSync } from "fflate";
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFContext, type PDFDocument } from "pdf-lib";
import { drawnSizes, name } from "./pdf-objects";

export type Bytes = Uint8Array<ArrayBuffer>;

/** Either a JPEG file, or bare pixels with three bytes each. */
export type Picture = { kind: "jpeg"; bytes: Bytes } | { kind: "rgb"; bytes: Bytes; width: number; height: number };

/** Draws a picture at a new size and stores it as JPEG. Browsers do it with a canvas, the tests with sharp. */
export type Recode = (picture: Picture, size: { width: number; height: number }, quality: number) => Promise<Bytes>;

export interface PdfPicture {
  ref: PDFRef;
  stream: PDFRawStream;
  width: number;
  height: number;
  /** Bytes in the file. */
  size: number;
  drawn: { width: number; height: number };
  read: () => Picture;
}

const numberOf = (context: PDFContext, dict: PDFDict, key: string) => context.lookupMaybe(dict.get(name(key)), PDFNumber)?.asNumber();

/** How many bytes a pixel has, or null for color spaces that a canvas would get wrong, such as CMYK for print. */
function channels(context: PDFContext, dict: PDFDict): 1 | 3 | null {
  const space = context.lookup(dict.get(name("ColorSpace")));
  if (space === name("DeviceRGB")) return 3;
  if (space === name("DeviceGray")) return 1;
  if (!(space instanceof PDFArray)) return null;
  const kind = context.lookup(space.get(0));
  if (kind === name("CalRGB")) return 3;
  if (kind === name("CalGray")) return 1;
  if (kind !== name("ICCBased")) return null;
  const profile = context.lookup(space.get(1));
  const count = profile instanceof PDFRawStream ? numberOf(context, profile.dict, "N") : undefined;
  return count === 3 || count === 1 ? count : null;
}

/** Undoes the row filters of PNG, which many programs use inside PDFs too. */
export function unfilter(data: Uint8Array, width: number, height: number, pixel: number): Bytes {
  const stride = width * pixel;
  if (data.length < (stride + 1) * height) throw new RangeError("The picture is cut off.");
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const from = y * (stride + 1);
    const type = data[from];
    const to = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const raw = data[from + 1 + x]!;
      const left = x >= pixel ? out[to + x - pixel]! : 0;
      const up = y > 0 ? out[to + x - stride]! : 0;
      const corner = x >= pixel && y > 0 ? out[to + x - stride - pixel]! : 0;
      let add = 0;
      if (type === 1) add = left;
      else if (type === 2) add = up;
      else if (type === 3) add = (left + up) >> 1;
      else if (type === 4) {
        const guess = left + up - corner;
        const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
        add = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      out[to + x] = raw + add;
    }
  }
  return out;
}

function readFlate(context: PDFContext, stream: PDFRawStream, width: number, height: number, pixel: 1 | 3): Picture {
  const parameters = context.lookupMaybe(stream.dict.get(name("DecodeParms")), PDFDict);
  const predictor = parameters ? (numberOf(context, parameters, "Predictor") ?? 1) : 1;
  const data = unzlibSync(stream.contents);
  const flat = predictor >= 10 ? unfilter(data, width, height, pixel) : data;
  if (flat.length < width * height * pixel) throw new RangeError("The picture is cut off.");
  if (pixel === 3) return { kind: "rgb", bytes: flat.slice(0, width * height * 3), width, height };
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i += 1) rgb.fill(flat[i]!, i * 3, i * 3 + 3);
  return { kind: "rgb", bytes: rgb, width, height };
}

/**
 * The pictures of a PDF that can be stored smaller without changing how they look in any other way. Left alone are masks, pictures with
 * one bit per pixel (scans in black and white are small already), CMYK, and formats that browsers can't read.
 */
export function findPictures(pdf: PDFDocument): PdfPicture[] {
  const { context } = pdf;
  const drawn = drawnSizes(pdf);
  const largest = pdf.getPages().reduce((max, page) => ({ width: Math.max(max.width, page.getWidth()), height: Math.max(max.height, page.getHeight()) }), { width: 1, height: 1 });
  const masks = new Set<PDFRef>();
  for (const [, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    for (const key of ["SMask", "Mask"]) {
      const mask = object.dict.get(name(key));
      if (mask instanceof PDFRef) masks.add(mask);
    }
  }
  const found: PdfPicture[] = [];
  for (const [ref, stream] of context.enumerateIndirectObjects()) {
    if (!(stream instanceof PDFRawStream) || masks.has(ref)) continue;
    const { dict } = stream;
    if (dict.get(name("Subtype")) !== name("Image") || dict.has(name("ImageMask")) || dict.has(name("Decode"))) continue;
    // A list of colors that count as see-through no longer fits once JPEG has shifted them.
    if (context.lookup(dict.get(name("Mask"))) instanceof PDFArray) continue;
    const soft = context.lookup(dict.get(name("SMask")));
    if (soft instanceof PDFRawStream && soft.dict.has(name("Matte"))) continue;
    const width = numberOf(context, dict, "Width");
    const height = numberOf(context, dict, "Height");
    const pixel = channels(context, dict);
    if (!width || !height || width * height < 4096 || pixel === null || numberOf(context, dict, "BitsPerComponent") !== 8) continue;

    let filter = context.lookup(dict.get(name("Filter")));
    if (filter instanceof PDFArray) filter = filter.size() === 1 ? context.lookup(filter.get(0)) : undefined;
    let read: () => Picture;
    if (filter === name("DCTDecode") && !dict.has(name("DecodeParms"))) read = () => ({ kind: "jpeg", bytes: stream.contents.slice() });
    else if (filter === name("FlateDecode") && !(context.lookup(dict.get(name("DecodeParms"))) instanceof PDFArray)) read = () => readFlate(context, stream, width, height, pixel);
    else continue;
    found.push({ ref, stream, width, height, size: stream.contents.length, drawn: drawn.get(ref) ?? largest, read });
  }
  return found;
}

/** The size in pixels that gives a picture this many dots per inch where it is drawn. Pictures are never made larger. */
export function targetSize({ width, height, drawn }: Pick<PdfPicture, "width" | "height" | "drawn">, dpi: number): { width: number; height: number } {
  const factor = Math.max((drawn.width / 72) * (dpi / width), (drawn.height / 72) * (dpi / height));
  // Under ten percent, the blur of drawing it again costs more than it saves.
  if (!(factor < 0.9)) return { width, height };
  return { width: Math.max(1, Math.round(width * factor)), height: Math.max(1, Math.round(height * factor)) };
}

export function replacePicture(context: PDFContext, { ref, stream }: PdfPicture, jpeg: Bytes, size: { width: number; height: number }): void {
  const dict = stream.dict.clone(context);
  // An ICC profile for three colors still describes them. Any other color space gives way to plain RGB, which is what the JPEG holds.
  const space = context.lookup(dict.get(name("ColorSpace")));
  if (!(space instanceof PDFArray && channels(context, dict) === 3)) dict.set(name("ColorSpace"), name("DeviceRGB"));
  dict.set(name("Width"), PDFNumber.of(size.width));
  dict.set(name("Height"), PDFNumber.of(size.height));
  dict.set(name("BitsPerComponent"), PDFNumber.of(8));
  dict.set(name("Filter"), PDFName.of("DCTDecode"));
  dict.delete(name("DecodeParms"));
  context.assign(ref, PDFRawStream.of(dict, jpeg));
}
