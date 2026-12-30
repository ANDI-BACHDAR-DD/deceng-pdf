import { unzlibSync } from "fflate";
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { crc32 } from "@/lib/image/crc32";
import { jpegTurns, stripJpeg, withDpi } from "@/lib/image/metadata";
import { imagesToPdf, type PageImage } from "@/lib/pdf/images-to-pdf";
import { PAPER, place, snapToPaper } from "@/lib/pdf/layout";
import { packBits } from "@/lib/scan/pixels";

const bytes = (buffer: Buffer) => new Uint8Array(buffer) as Uint8Array<ArrayBuffer>;
const picture = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#4f46e5" } });
const photo = async (width: number, height: number, orientation = 1) =>
  bytes(await picture(width, height).withExif({ IFD0: { Make: "SecretPhone" }, IFD3: { GPSLatitude: "7/1 46/1 12/1" } }).withMetadata({ orientation }).jpeg().toBuffer());

describe("layout", () => {
  it("centers a photo on A4 inside its margins, without distortion", () => {
    const { page, image } = place({ width: 4000, height: 3000 }, { paper: "a4", orientation: "auto", marginMm: 10 });
    expect(page.width).toBeCloseTo(841.89, 1);
    expect(image.width / image.height).toBeCloseTo(4 / 3, 6);
    expect(image.x).toBeCloseTo((page.width - image.width) / 2, 6);
    expect(Math.min(image.x, image.y)).toBeCloseTo(28.35, 1);
  });
  it("keeps the orientation somebody asked for", () => {
    const { page } = place({ width: 4000, height: 3000 }, { paper: "letter", orientation: "portrait", marginMm: 0 });
    expect(page).toEqual({ width: 612, height: 792 });
  });
  it("cuts the page to the picture when asked to fit", () => {
    const { page, image } = place({ width: 500, height: 1000 }, { paper: "fit", orientation: "auto", marginMm: 0 });
    expect(page).toEqual({ width: image.width, height: image.height });
    expect(page.height).toBeCloseTo(PAPER.a4.height, 6);
  });
  it("sets a scan of a sheet to the exact paper, and leaves an ID card alone", () => {
    const sheet = snapToPaper({ width: 1000, height: 1460 }, "a4");
    expect(sheet.height / sheet.width).toBeCloseTo(297 / 210, 2);
    expect(snapToPaper({ width: 856, height: 540 }, "a4")).toEqual({ width: 856, height: 540 });
  });
});

describe("pictures", () => {
  it("lose place and device, and nothing else", async () => {
    const original = await photo(60, 40);
    expect(Buffer.from(original).toString("latin1")).toContain("SecretPhone");
    const clean = stripJpeg(original);
    expect(Buffer.from(clean).toString("latin1")).not.toMatch(/SecretPhone|Exif/);
    const [before, after] = await Promise.all([original, clean].map((image) => sharp(image).raw().toBuffer()));
    expect(after!.equals(before!)).toBe(true);
  });
  it.each([[1, 0], [6, 1], [3, 2], [8, 3], [2, null], [5, null]])("with EXIF orientation %d need %j quarter turns", async (orientation, turns) => {
    expect(jpegTurns(await photo(20, 10, orientation))).toBe(turns);
  });
  it("carry their resolution, so that they print at the size of the page", async () => {
    // Browsers write a JFIF header, as sharp does here.
    const jpg = withDpi(bytes(await picture(30, 30).jpeg().toBuffer()), 300);
    const png = withDpi(bytes(await picture(30, 30).png().toBuffer()), 300);
    expect((await sharp(jpg).metadata()).density).toBe(300);
    expect((await sharp(png).metadata()).density).toBe(300);
    expect((await sharp(png).raw().toBuffer()).length).toBe(2700);
  });
  it("use the usual checksum", () => expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926));
});

describe("building a PDF", () => {
  const options = { paper: "a4", orientation: "auto", marginMm: 0 } as const;
  it("makes one page per picture, in order, and reports progress", async () => {
    const images: PageImage[] = [
      { kind: "file", bytes: await photo(300, 200), turns: 0 },
      { kind: "file", bytes: await photo(300, 200), turns: 1 },
      { kind: "file", bytes: bytes(await picture(10, 20).png().toBuffer()), turns: 0 },
    ];
    const steps: number[] = [];
    const file = await imagesToPdf(images, { ...options, onPage: (done) => steps.push(done) });
    const pdf = await PDFDocument.load(file);
    expect(pdf.getPages().map((page) => page.getWidth() > page.getHeight())).toEqual([true, false, false]);
    expect(steps).toEqual([1, 2, 3]);
    expect(Buffer.from(file).toString("latin1")).not.toMatch(/SecretPhone/);
  });
  it("stores a crisp scan as single bits", async () => {
    const mask = Uint8Array.from({ length: 1000 * 1414 }, (_, i) => (i % 97 === 0 ? 1 : 0));
    const packed = packBits(mask, 1000, 1414);
    const file = await imagesToPdf([{ kind: "bits", bytes: packed, width: 1000, height: 1414 }], options);
    const pdf = await PDFDocument.load(file);
    const resources = pdf.getPage(0).node.Resources()!.lookup(PDFName.of("XObject"), PDFDict);
    const image = resources.lookup(resources.keys()[0]!) as PDFRawStream;
    expect(image.dict.get(PDFName.of("BitsPerComponent"))?.toString()).toBe("1");
    expect(unzlibSync(image.contents)).toEqual(packed);
  });
  it("refuses to make an empty file", async () => {
    await expect(imagesToPdf([], options)).rejects.toThrow("Add at least one page first.");
  });
});
