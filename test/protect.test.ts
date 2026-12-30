import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, StandardFonts, decodePDFRawStream, degrees } from "pdf-lib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { hasTransparency, inkBox, liftInk } from "@/lib/image/signature";
import { photoNotes } from "@/lib/image/metadata";
import { lockPdf, passwordStrength, unlockPdf } from "@/lib/pdf/lock";
import { cleanMetadata, inspectMetadata, readableDate } from "@/lib/pdf/metadata";
import { assemble, splitRanges } from "@/lib/pdf/organize";
import { missingLetters, stampPdf, visiblePage, watermarkSpots } from "@/lib/pdf/stamp";
import { parsePageRange } from "@/lib/page-range";
import { pixels } from "@/lib/scan/pixels";
import { readFileSync } from "node:fs";

const wasm = fileURLToPath(new URL("../node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.wasm", import.meta.url));
const inter = new Uint8Array(readFileSync(new URL("../assets/fonts/inter-mark.ttf", import.meta.url)));
const own = (buffer: Buffer) => new Uint8Array(buffer) as Uint8Array<ArrayBuffer>;

/** Pages that can be told apart by their width: 201, 202, 203 and so on. */
async function numbered(count: number, first = 201): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < count; i += 1) pdf.addPage([first + i, 400]).drawText(`Page ${i + 1}`, { x: 20, y: 200, font: await pdf.embedFont(StandardFonts.Helvetica) });
  return pdf.save();
}
const widths = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((page) => page.getWidth());

describe("putting pages together", () => {
  it("takes pages of several files in any order, more than once, and turned", async () => {
    const [bytes] = await assemble([await numbered(3), await numbered(2, 301)], [[{ source: 1, page: 1, turns: 0 }, { source: 0, page: 2, turns: 1 }, { source: 0, page: 0, turns: 0 }, { source: 0, page: 0, turns: 2 }]]);
    expect(await widths(bytes!)).toEqual([302, 203, 201, 201]);
    expect((await PDFDocument.load(bytes!)).getPages().map((page) => page.getRotation().angle)).toEqual([0, 90, 0, 180]);
  });
  it("adds a turn to one that is there already", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([100, 200]).setRotation(degrees(270));
    const [bytes] = await assemble([await pdf.save()], [[{ source: 0, page: 0, turns: 1 }]]);
    expect((await PDFDocument.load(bytes!)).getPage(0).getRotation().angle).toBe(0);
  });
  it("splits into one file per range, or one per page", async () => {
    const plan = splitRanges("1-2, 5, 4-3", 5, parsePageRange);
    expect(plan).toEqual({ ok: true, groups: [[1, 2], [5], [4, 3]] });
    expect(splitRanges(" ", 3, parsePageRange)).toEqual({ ok: true, groups: [[1], [2], [3]] });
    expect(splitRanges("1, 9", 5, parsePageRange)).toEqual({ ok: false, error: "This PDF ends at page 5." });
    const files = await assemble([await numbered(5)], plan.ok ? plan.groups.map((group) => group.map((page) => ({ source: 0, page: page - 1, turns: 0 }))) : []);
    expect(await Promise.all(files.map(widths))).toEqual([[201, 202], [205], [204, 203]]);
  });
});

describe("locking", () => {
  it("encrypts so that only the password opens it, spaces and accents included", async () => {
    const plain = await numbered(2);
    const locked = await lockPdf(plain, "kata sandi é 9!", wasm);
    expect(Buffer.from(locked).toString("latin1")).toMatch(/\/AESV3/);
    await expect(PDFDocument.load(locked)).rejects.toThrow(/encrypted/i);
    await expect(unlockPdf(locked, "salah", wasm)).rejects.toMatchObject({ reason: "wrong-password" });
    await expect(unlockPdf(locked, "", wasm)).rejects.toMatchObject({ reason: "wrong-password" });
    expect(await widths(await unlockPdf(locked, "kata sandi é 9!", wasm))).toEqual([201, 202]);
  });
  it("says when a file is no PDF", async () => {
    await expect(lockPdf(new TextEncoder().encode("hello"), "x", wasm)).rejects.toMatchObject({ reason: "failed" });
  });
  it("tells weak passwords from strong ones", () => {
    expect(["123456", "31121999", "aaaaaaaaaaaa", "password1", "kucing"].map(passwordStrength)).toEqual(Array(5).fill("weak"));
    expect(passwordStrength("kucing makan7")).not.toBe("weak");
    expect(passwordStrength("Tujuh kuda biru lari!")).toBe("strong");
  });
});

describe("hidden data", () => {
  async function gossip(): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    pdf.setAuthor("Andi B.");
    pdf.setTitle("Draf");
    pdf.setCreator("Microsoft Word");
    pdf.catalog.set(PDFName.of("Metadata"), pdf.context.register(pdf.context.stream("<x><dc:creator><rdf:Seq><rdf:li>Andi Hidden</rdf:li></rdf:Seq></dc:creator></x>", { Type: "Metadata", Subtype: "XML" })));
    const page = pdf.addPage();
    const photo = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#4f46e5" } }).withExif({ IFD0: { Make: "Samsung", Model: "Samsung S99" }, IFD3: { GPSLatitude: "7/1 46/1 12/1" } }).jpeg().toBuffer();
    page.drawImage(await pdf.embedJpg(own(photo)), { x: 0, y: 0 });
    page.node.set(PDFName.of("Annots"), pdf.context.obj([
      pdf.context.obj({ Type: "Annot", Subtype: "Text", Rect: [0, 0, 9, 9], T: PDFString.of("Reviewer Siti"), Contents: PDFString.of("fix this") }),
      pdf.context.obj({ Type: "Annot", Subtype: "Widget", FT: "Tx", Rect: [0, 0, 9, 9], T: PDFHexString.fromText("field_name") }),
    ]));
    return pdf.save();
  }
  it("is found in all its hiding places", async () => {
    const { findings } = await inspectMetadata(await gossip());
    const by = Object.fromEntries(findings.map(({ label, value }) => [label, value]));
    expect(by).toMatchObject({ Author: "Andi B.", Title: "Draf", "Made with": "Microsoft Word", "Author, hidden copy": "Andi Hidden", "Names in comments": "Reviewer Siti", "Places in photos": "GPS position in 1 photo", Cameras: "Samsung S99" });
    expect(findings.filter((finding) => finding.personal).map((finding) => finding.label)).toEqual(["Author", "Author, hidden copy", "Names in comments", "Places in photos", "Cameras"]);
  });
  it("is gone afterwards, while comments, form fields and pictures stay", async () => {
    const { bytes, left } = await cleanMetadata(await gossip());
    expect(left).toEqual([]);
    const raw = Buffer.from(await (await PDFDocument.load(bytes, { updateMetadata: false })).save({ useObjectStreams: false })).toString("latin1");
    expect(raw).not.toMatch(/Andi|Samsung|Siti|Microsoft|Exif/);
    const notes = (await PDFDocument.load(bytes)).getPage(0).node.Annots()!;
    expect(notes.lookup(0, PDFDict).get(PDFName.of("Contents"))?.toString()).toBe("(fix this)");
    expect(notes.lookup(1, PDFDict).has(PDFName.of("T"))).toBe(true);
  });
  it("shows dates that people can read", () => {
    expect(readableDate("D:20260203021405+07'00'")).toBe("3 Feb 2026, 02:14");
    expect(readableDate("yesterday")).toBe("yesterday");
  });
  it("in a photo without notes is nothing", async () => {
    expect(photoNotes(own(await sharp({ create: { width: 9, height: 9, channels: 3, background: "red" } }).jpeg().toBuffer()))).toBeNull();
  });
});

describe("stamps", () => {
  it.each([[0, [10, 380]], [90, [20, 10]], [180, [190, 20]], [270, [180, 390]]] as const)("find their place on a page turned by %d degrees", async (angle, corner) => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([200, 400]);
    page.setRotation(degrees(angle));
    const { width, height, matrix: [a, b, c, d, e, f] } = visiblePage(page);
    expect([width, height]).toEqual(angle % 180 === 0 ? [200, 400] : [400, 200]);
    // A point 10 from the left and 20 from the top, as the reader sees it.
    const [u, v] = [10, height - 20];
    expect([a * u + c * v + e, b * u + d * v + f]).toEqual(corner);
  });
  it("run across the page once, shrunk to fit, or cover all of it", () => {
    const page = { width: 595, height: 842 };
    const once = watermarkSpots(page, { size: 0.2, tiled: false }, 20);
    expect(once.spots).toEqual([{ x: 297.5, y: 421 }]);
    expect(once.size * 20 * Math.cos((35 * Math.PI) / 180)).toBeLessThanOrEqual(595);
    const { spots } = watermarkSpots(page, { size: 0.03, tiled: true }, 12);
    for (const [left, top] of [[0, 0], [297, 0], [0, 421], [297, 421]] as const) expect(spots.some((spot) => spot.x >= left && spot.x < left + 298 && spot.y >= top && spot.y < top + 421)).toBe(true);
    expect(spots.length).toBeLessThan(200);
  });
  it("go into the PDF as text and picture, with every letter of the font", async () => {
    const source = await numbered(2);
    const signature = own(await sharp({ create: { width: 90, height: 40, channels: 4, background: { r: 0, g: 0, b: 90, alpha: 0.5 } } }).png().toBuffer());
    const bytes = await stampPdf(source, [signature], [{ picture: 0, page: 1, x: 0.5, y: 0.5, width: 0.3, height: 0.1 }], { text: "UNTUK VERIFIKASI – Σ", size: 0.05, opacity: 0.25, color: "#F43F5E", tiled: true }, inter);
    expect(await widths(bytes)).toEqual([201, 202]);
    expect(bytes.length - source.length).toBeLessThan(60_000);
    const inside = (await PDFDocument.load(bytes)).context.enumerateIndirectObjects().flatMap(([, item]) => (item instanceof PDFRawStream ? [decodePDFRawStream(item).decode()] : []));
    expect(inside.some((stream) => Buffer.from(stream).equals(Buffer.from(inter)))).toBe(true);
    expect(missingLetters("SALINAN – Σ 100%")).toEqual([]);
    expect(missingLetters("Rahasia 🔒🔒 سر")).toEqual(["🔒", "س", "ر"]);
  });
});

describe("signatures from a photo", () => {
  it("lose the paper with its shadow, and keep the ink", () => {
    const photo = pixels(300, 200);
    for (let y = 0; y < 200; y += 1) for (let x = 0; x < 300; x += 1) {
      const light = 1 - (x / 300) * 0.5;
      const ink = y > 90 && y < 96 && x > 60 && x < 240;
      photo.data.set(ink ? [30 * light, 40 * light, 130 * light, 255] : [225 * light, 222 * light, 214 * light, 255], (y * 300 + x) * 4);
    }
    expect(hasTransparency(photo)).toBe(false);
    const lifted = liftInk(photo);
    expect(hasTransparency(lifted)).toBe(true);
    const box = inkBox(lifted)!;
    expect(box.x).toBeGreaterThanOrEqual(60);
    expect(box.width).toBeGreaterThan(170);
    expect([box.y, box.height]).toEqual([91, 5]);
    const [r, , b, alpha] = lifted.data.subarray((93 * 300 + 150) * 4) as unknown as [number, number, number, number];
    expect(b).toBeGreaterThan(r + 40);
    expect(alpha).toBe(255);
    expect(inkBox(pixels(5, 5))).toBeNull();
  });
});

// The tests above use the compiled qpdf on both sides. Where the real one is installed, it has the last word.
const qpdf = (() => { try { execFileSync("qpdf", ["--version"]); return true; } catch { return false; } })();
describe.runIf(qpdf)("the real qpdf", () => {
  it("agrees that the file is locked with AES-256", async () => {
    const { writeFileSync, mkdtempSync } = await import("node:fs");
    const path = `${mkdtempSync("/tmp/deceng-")}/locked.pdf`;
    writeFileSync(path, await lockPdf(await numbered(1), "rahasia-1", wasm));
    expect(execFileSync("qpdf", ["--password=rahasia-1", "--show-encryption", path]).toString()).toMatch(/AESv3/);
  });
});
