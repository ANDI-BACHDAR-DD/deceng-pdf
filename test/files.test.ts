import { describe, expect, it } from "vitest";
import { detectKind, extensionOf, kindOf } from "@/lib/files";
import { formatBytes, plural, savedPercent } from "@/lib/format";
import { matchScore, TOOLS, toolsFor } from "@/lib/tools";
import { useTray } from "@/stores/tray";

const bytes = (...parts: (string | number[])[]) => Uint8Array.from(parts.flatMap((part) => (typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : part)));
const file = (name: string, content: Uint8Array<ArrayBuffer> | string) => new File([content], name);

describe("telling files apart", () => {
  it("goes by the content, not by the name", () => {
    expect(kindOf("ijazah.pdf", bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe("image");
    expect(kindOf("photo.jpg", bytes("%PDF-1.7"))).toBe("pdf");
    expect(kindOf("shifted.pdf", bytes("\n\n%PDF-1.4"))).toBe("pdf");
    expect(kindOf("a.webp", bytes("RIFF", [1, 2, 3, 4], "WEBP"))).toBe("image");
    expect(kindOf("a.png", bytes([0x89], "PNG"))).toBe("image");
  });
  it("tells workbooks from other Office files and archives", () => {
    const zip = bytes("PK", [3, 4]);
    expect(kindOf("nilai.xlsx", zip)).toBe("sheet");
    expect(kindOf("surat.docx", zip)).toBeNull();
    expect(kindOf("old.xls", bytes([0xd0, 0xcf, 0x11, 0xe0]))).toBe("sheet");
  });
  it("takes CSV only when it is text", () => {
    expect(kindOf("data.CSV", bytes("a,b\n1,2"))).toBe("sheet");
    expect(kindOf("data.csv", bytes([0, 1, 2]))).toBeNull();
    expect(kindOf("notes.txt", bytes("hello"))).toBeNull();
  });
  it("reads real File objects and their extensions", async () => {
    expect(await detectKind(file("x", "%PDF-1.7"))).toBe("pdf");
    expect([extensionOf("a.b.xlsx"), extensionOf(".env"), extensionOf("scan")]).toEqual(["XLSX", "FILE", "FILE"]);
  });
});

describe("sizes", () => {
  it.each([[0, "0 B"], [1023, "1023 B"], [1024, "1 KB"], [640 * 1024, "640 KB"], [1024 * 1024 - 1, "1.00 MB"], [8.42 * 1024 * 1024, "8.42 MB"], [250 * 1024 * 1024, "250.0 MB"], [Number.NaN, "0 B"]])("%d bytes read %s", (value, text) => {
    expect(formatBytes(value)).toBe(text);
  });
  it("count what was saved, never less than nothing", () => {
    expect(savedPercent(8.4 * 1024, 0.68 * 1024)).toBe(91.9);
    expect(savedPercent(100, 130)).toBe(0);
    expect(savedPercent(0, 0)).toBe(0);
  });
  it("agree in number", () => expect([plural(1, "file"), plural(0, "file"), plural(1200, "file")]).toEqual(["1 file", "0 files", "1,200 files"]));
});

describe("tool catalog", () => {
  it("has nine tools with addresses of their own", () => {
    expect(new Set(TOOLS.map((tool) => tool.slug)).size).toBe(9);
  });
  it("is found by what people type, in English or Indonesian", () => {
    const find = (query: string) => TOOLS.map((tool) => ({ slug: tool.slug, score: matchScore(tool.name, query, tool.keywords) })).filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score).map((hit) => hit.slug);
    expect(find("tanda")).toEqual(["sign-watermark"]);
    expect(find("kompres")).toEqual(["compress"]);
    expect(find("excel pdf")).toEqual(["spreadsheet-to-pdf"]);
    expect(find("merge")[0]).toBe("organize");
    expect(find("zzz")).toEqual([]);
  });
  it("offers what fits, the best fit first", () => {
    expect(toolsFor(["sheet"]).map((tool) => tool.slug)).toEqual(["spreadsheet-to-pdf"]);
    expect(toolsFor(["image", "image"]).map((tool) => tool.slug)).toEqual(["scan", "images-to-pdf"]);
    expect(toolsFor([])).toEqual([]);
  });
});

describe("the tray", () => {
  it("keeps what it can open and names what it can't", async () => {
    const tray = useTray.getState();
    const added = await tray.add([file("a.pdf", "%PDF-1.7"), file("notes.docx", bytes("PK", [3, 4])), file("empty.pdf", "")]);
    expect(added).toHaveLength(1);
    expect(useTray.getState().notice).toContain("2 files can't be opened");
    await tray.add([file("notes.docx", "x")]);
    expect(useTray.getState().notice).toContain("notes.docx");
    tray.remove(added[0]?.id ?? "");
    expect(useTray.getState().files).toEqual([]);
  });
});
