import { degrees, PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts } from "pdf-lib";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { chooseLevel, compressPdf, inspectPdf, LADDER, samplePages } from "@/lib/compress/compress";
import { findPictures, targetSize, unfilter, type Bytes, type Recode } from "@/lib/compress/images";
import { placements } from "@/lib/compress/pdf-objects";
import { resizePages } from "@/lib/compress/resize";

const own = (buffer: Buffer) => new Uint8Array(buffer) as Bytes;
const recode: Recode = async (picture, size, quality) => {
  const image = picture.kind === "jpeg" ? sharp(picture.bytes) : sharp(picture.bytes, { raw: { width: picture.width, height: picture.height, channels: 3 } });
  return own(await image.resize(size.width, size.height, { fit: "fill" }).jpeg({ quality: Math.round(quality * 100) }).toBuffer());
};

/** Something with the detail of a photo, so that sizes behave as they do with real ones. */
async function photo(width: number, height: number): Promise<Bytes> {
  const data = Buffer.alloc(width * height * 3);
  let seed = 7;
  for (let i = 0; i < data.length; i += 1) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    data[i] = 120 + 70 * Math.sin(i / 900) + 40 * Math.cos(Math.floor(i / (width * 3)) / 37) + (seed % 24);
  }
  return own(await sharp(data, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toBuffer());
}

let report: Bytes;
beforeAll(async () => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const big = await pdf.embedJpg(await photo(2400, 1800));
  for (let i = 0; i < 3; i += 1) {
    const page = pdf.addPage([595.28, 841.89]);
    page.drawText(`Bab ${i + 1}: mobilitas`, { x: 60, y: 780, size: 20, font });
    page.drawImage(big, { x: 60, y: 400, width: 288, height: 216 });
  }
  const leftover = pdf.context.register(pdf.context.stream(new Uint8Array(200_000).map((_, i) => (i * 7919) % 251)));
  expect(leftover).toBeDefined();
  report = (await pdf.save()) as Bytes;
}, 60_000);

describe("reading page instructions", () => {
  const read = (text: string) => [...placements(new TextEncoder().encode(text))].map((step) => (step.op === "Do" ? step.name : step.op));
  it("finds pictures, and is not fooled by text, comments or inline pictures", () => {
    expect(read("q 1 0 0 1 5 5 cm /Im1 Do Q")).toEqual(["q", "cm", "Im1", "Q"]);
    expect(read("BT (a \\) /X Do (nested) ) Tj ET % /Y Do\n/Im2 Do")).toEqual(["Im2"]);
    expect(read("BI /W 2 ID \x00/Z Do Q\x01 EI /Im3 Do")).toEqual(["Im3"]);
  });
});

describe("pictures in a PDF", () => {
  it("are found once, with the size at which they are drawn", async () => {
    const pictures = findPictures(await PDFDocument.load(report));
    expect(pictures).toHaveLength(1);
    expect(pictures[0]!.drawn.width).toBeCloseTo(288, 1);
    // 288 points are 4 inches, so 2,400 pixels are 600 DPI.
    expect(targetSize(pictures[0]!, 150)).toEqual({ width: 600, height: 450 });
    expect(targetSize(pictures[0]!, 1200)).toEqual({ width: 2400, height: 1800 });
  });
  it("in the format of PNG are read back exactly", async () => {
    const [width, height] = [90, 70];
    const pixels = Buffer.from(Uint8Array.from({ length: width * height * 3 }, (_, i) => (i * i) % 253));
    for (const adaptiveFiltering of [true, false]) {
      const png = await sharp(pixels, { raw: { width, height, channels: 3 } }).png({ adaptiveFiltering }).toBuffer();
      const { unzlibSync } = await import("fflate");
      const start = png.indexOf("IDAT");
      const length = png.readUInt32BE(start - 4);
      expect(Buffer.from(unfilter(unzlibSync(png.subarray(start + 4, start + 4 + length)), width, height, 3)).equals(pixels)).toBe(true);
    }
  });
  it("keep their transparency when they shrink", async () => {
    const pdf = await PDFDocument.create();
    const raw = Buffer.alloc(800 * 800 * 4).map((_, i) => (i % 4 === 3 ? (i / 3200) % 255 : (i * 31) % 200));
    const image = await pdf.embedPng(own(await sharp(raw, { raw: { width: 800, height: 800, channels: 4 } }).png().toBuffer()));
    pdf.addPage([400, 400]).drawImage(image, { x: 0, y: 0, width: 200, height: 200 });
    const { bytes, pictures } = await compressPdf(await pdf.save(), { kind: "level", level: { dpi: 72, quality: 0.5 } }, "keep", recode);
    expect(pictures).toBe(1);
    const after = await PDFDocument.load(bytes);
    const streams = after.context.enumerateIndirectObjects().map(([, object]) => object).filter((object): object is PDFRawStream => object instanceof PDFRawStream && object.dict.has(PDFName.of("SMask")));
    expect(streams).toHaveLength(1);
    expect(streams[0]!.dict.get(PDFName.of("Filter"))).toBe(PDFName.of("DCTDecode"));
  });
});

describe("compressing", () => {
  it("drops what nothing points to, without touching a picture", async () => {
    const { bytes, level } = await compressPdf(report, { kind: "size", bytes: report.length - 100_000 }, "keep", recode);
    expect(level).toBeNull();
    expect(report.length - bytes.length).toBeGreaterThan(190_000);
  });
  it.each([500, 200, 100, 50])("gets under %d KB, with the best quality that fits", async (kilobytes) => {
    const goal = kilobytes * 1024;
    const result = await compressPdf(report, { kind: "size", bytes: goal }, "keep", recode);
    expect(result.bytes.length).toBeLessThanOrEqual(goal);
    const step = LADDER.indexOf(result.level!);
    expect(step).toBeGreaterThanOrEqual(0);
    if (step > 0) {
      const better = await compressPdf(report, { kind: "level", level: LADDER[step - 1]! }, "keep", recode);
      expect(better.bytes.length).toBeGreaterThan(goal * 0.99);
    }
    expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(3);
  });
  it("goes as low as it can when the goal is out of reach", async () => {
    const result = await compressPdf(report, { kind: "size", bytes: 500 }, "keep", recode);
    expect(result.level).toBe(LADDER.at(-1));
    expect(result.bytes.length).toBeGreaterThan(500);
  });
  it("leaves pictures alone that would not get smaller", async () => {
    const once = await compressPdf(report, { kind: "level", level: { dpi: 100, quality: 0.5 } }, "keep", recode);
    const twice = await compressPdf(once.bytes, { kind: "level", level: { dpi: 100, quality: 0.5 } }, "keep", recode);
    expect(twice.pictures).toBe(0);
    expect(twice.bytes.length).toBeLessThanOrEqual(once.bytes.length + 50);
  });
  it("tells facts that change the plan", async () => {
    expect(await inspectPdf(report)).toEqual({ pages: 3, encrypted: false, signed: false });
  });
});

describe("page sizes", () => {
  async function sample(rotation = 0) {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([2000, 3000]);
    page.setCropBox(100, 200, 1000, 1500);
    page.setRotation(degrees(rotation));
    page.drawText("x", { x: 600, y: 900 });
    page.node.set(PDFName.of("Annots"), pdf.context.obj([pdf.context.register(pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: [100, 200, 1100, 1700] }))]));
    return { pdf, page };
  }
  it("become A4, with the visible part centered and links in place", async () => {
    const { pdf, page } = await sample();
    resizePages(pdf, "a4-portrait");
    expect(page.getSize().width).toBeCloseTo(595.28, 1);
    expect(page.getCropBox()).toEqual(page.getMediaBox());
    const rect = page.node.Annots()!.lookup(0, PDFDict).lookup(PDFName.of("Rect"))!.toString().match(/[\d.]+/g)!.map(Number);
    // 1000 by 1500 fits into A4 by its height: 561 points wide, 842 high.
    expect(rect[2]! - rect[0]!).toBeCloseTo(561.26, 0);
    expect(rect[0]!).toBeCloseTo((595.28 - 561.26) / 2, 0);
    expect(rect[1]!).toBeCloseTo(0, 1);
  });
  it("respect pages that are shown turned", async () => {
    const { pdf, page } = await sample(90);
    resizePages(pdf, "a4-portrait");
    // Seen upright by the reader, stored lying down.
    expect(page.getSize().width).toBeCloseTo(841.89, 1);
  });
  it("stay untouched when they have the right size already", async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595.28, 841.89]);
    page.drawText("x");
    const before = page.node.toString();
    resizePages(pdf, "a4-portrait");
    expect(page.node.toString()).toBe(before);
  });
});

describe("pages as pictures", () => {
  it("are judged by a few of them", () => {
    expect(samplePages(3, 5)).toEqual([1, 2, 3]);
    expect(samplePages(100, 5)).toEqual([1, 26, 51, 75, 100]);
    expect(chooseLevel([900, 700, 400, 300], 500)).toBe(2);
    expect(chooseLevel([900, 700], 100)).toBe(1);
  });
});
