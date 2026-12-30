import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { planColumns, SMALLEST } from "@/lib/sheet/columns";
import { decodeText, guessHeader, looksNumeric, readCsv, readWorkbook, swapSeparators, type Cell } from "@/lib/sheet/table";
import { sheetsToPdf, type SheetOptions } from "@/lib/sheet/to-pdf";

const utf8 = (text: string) => new TextEncoder().encode(text);
const font = (name: string) => new Uint8Array(readFileSync(new URL(`../node_modules/@expo-google-fonts/inter/${name}.ttf`, import.meta.url)));
const fonts = { regular: font("400Regular/Inter_400Regular"), bold: font("600SemiBold/Inter_600SemiBold") };
const texts = (rows: Cell[][]) => rows.map((row) => row.map((cell) => cell.text));

function workbook(build: (sheet: XLSX.WorkSheet, book: XLSX.WorkBook) => void, rows: unknown[][]): Uint8Array {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(book, sheet, "Data");
  build(sheet, book);
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

describe("reading workbooks", () => {
  const file = workbook((sheet, book) => {
    sheet["B2"]!.z = '"Rp" #,##0.00';
    sheet["C2"]!.z = "m/d/yy";
    sheet["!cols"] = [{}, {}, {}, { hidden: true }];
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["secret"]]), "Hidden");
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Kota", "Jumlah"], ["Yogyakarta", 7]]), "Kota");
    book.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 1 }, { Hidden: 0 }] };
  }, [["Nama", "Biaya", "Tanggal", "Catatan"], ["Andi", 1250000.5, 46387, "x"]]);

  it("shows numbers and dates as the cells do, and leaves hidden parts out", () => {
    const [data, kota, ...none] = readWorkbook(file, "point");
    expect(none).toEqual([]);
    expect(kota!.name).toBe("Kota");
    expect(texts(data!.rows)).toEqual([["Nama", "Biaya", "Tanggal"], ["Andi", "Rp 1,250,000.50", "12/31/26"]]);
    expect(data!.rows[1]!.map((cell) => cell.number)).toEqual([false, true, false]);
  });
  it("writes them the Indonesian way when asked", () => {
    expect(texts(readWorkbook(file, "comma")[0]!.rows)[1]).toEqual(["Andi", "Rp 1.250.000,50", "31/12/2026"]);
  });
  it("keeps wide cells wide, and cuts empty edges", () => {
    const merged = workbook((sheet) => { sheet["!merges"] = [XLSX.utils.decode_range("B2:D2")]; }, [[], [null, "Laporan", null, null], [null, "a", "b", "c"], [null, null, null, null]]);
    const [table] = readWorkbook(merged, "point");
    expect(table).toMatchObject({ columns: 3 });
    expect(table!.rows.map((row) => row.map(({ text, span }) => [text, span]))).toEqual([[["Laporan", 3]], [["a", 1], ["b", 1], ["c", 1]]]);
  });
});

describe("reading CSV", () => {
  it("finds the separator, also the semicolon of Indonesian Excel", () => {
    expect(texts(readCsv("x", utf8('Nama;Nilai\n"Andi; B";90,5\n\n'))[0]!.rows)).toEqual([["Nama", "Nilai"], ["Andi; B", "90,5"]]);
    expect(readCsv("x", utf8("a\tb\n1\t2"))[0]!.columns).toBe(2);
  });
  it("reads old encodings and byte order marks", () => {
    expect(decodeText(Uint8Array.of(0x43, 0x61, 0x66, 0xe9))).toBe("Café");
    expect(decodeText(utf8("\ufeffNama"))).toBe("Nama");
  });
  it("tells amounts from phone and ID numbers", () => {
    for (const text of ["12", "-3.5", "1.250.000", "Rp 5.000", "45%", "0,25", "$ 12.50", "(300)"]) expect(looksNumeric(text), text).toBe(true);
    for (const text of ["081234567890", "3471010101990001", "Bab 3", "2026-12-31", "", "A12", "12:30"]) expect(looksNumeric(text), text).toBe(false);
  });
  it("swaps separators and nothing else", () => expect(swapSeparators("-1,234.50 %")).toBe("-1.234,50 %"));
});

describe("the row with the names", () => {
  const of = (text: string) => guessHeader(readCsv("x", utf8(text))[0]!);
  it("is found below a title", () => expect(of("Laporan Keuangan,,\nPer Desember 2026,,\nNama,Jumlah,Kota\nA,1,B")).toBe(2));
  it("is the first row in a plain table", () => expect(of("Nama,Jumlah\nA,1")).toBe(0));
  it("is missing when the data starts at once", () => expect(of("1,2,3\n4,5,6")).toBe(-1));
});

describe("widths of columns", () => {
  const row = (...cells: string[]): Cell[] => cells.map((text) => ({ text, number: false, span: 1 }));
  // Every letter is a fifth of a millimeter wide at one point.
  const plan = (rows: Cell[][], available: number, wide: "shrink" | "split" = "shrink") => planColumns(rows, rows[0]!.length, { available, padding: 1, measure: (text) => text.length * 0.2, wide });
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  it("keep a small table at its natural width, in the largest print", () => {
    const { fontSize, widths } = plan([row("ab", "cd")], 200);
    expect(fontSize).toBe(9);
    expect(sum(widths)).toBeLessThan(20);
  });
  it("wrap long text before the print gets tiny", () => {
    const { fontSize, widths, split } = plan([row("No", "lorem ipsum ".repeat(20), "Kota")], 100);
    expect([fontSize, split]).toEqual([8, false]);
    expect(sum(widths)).toBeCloseTo(100, 5);
    expect(widths[1]!).toBeGreaterThan(widths[0]! * 3);
  });
  it("shrink many columns, and split only when nothing else is left", () => {
    const shrunk = plan([row(...Array.from({ length: 12 }, () => "12345"))], 100);
    expect(shrunk.fontSize).toBeLessThan(8);
    expect(sum(shrunk.widths)).toBeLessThanOrEqual(100.001);
    expect(plan([row(...Array.from({ length: 40 }, () => "1234567890"))], 100)).toMatchObject({ fontSize: SMALLEST, split: true });
  });
});

describe("tables as PDF", () => {
  const options: SheetOptions = { paper: "a4", orientation: "landscape", theme: "academic", title: "Nilai – Σ ≤ 4", wide: "shrink" };
  const table = readCsv("Nilai", utf8(["No;Nama;Nilai", ...Array.from({ length: 120 }, (_, i) => `${i + 1};Mahasiswa ${i + 1};${(i * 7) % 100}`)].join("\n")))[0]!;
  it.each(["academic", "slate", "grid"] as const)("in the style %s run over several pages of the chosen paper", async (theme) => {
    const bytes = sheetsToPdf([{ table, header: 0 }], { ...options, theme }, fonts);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(2);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(841.89, 0);
    expect(bytes.length).toBeLessThan(200_000);
  });
  it("start every sheet on a new page, on F4 as well", async () => {
    const small = { table: { ...table, rows: table.rows.slice(0, 5) }, header: 0 };
    const pdf = await PDFDocument.load(sheetsToPdf([small, small, small], { ...options, paper: "f4", orientation: "portrait" }, fonts));
    expect(pdf.getPageCount()).toBe(3);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo((330 / 25.4) * 72, 0);
  });
  it("split a table that is far too wide", async () => {
    const wide = readCsv("w", utf8([Array.from({ length: 40 }, (_, i) => `Kolom ${i}`).join(), Array.from({ length: 40 }, (_, i) => `isi-${i}-panjang`).join()].join("\n")))[0]!;
    expect((await PDFDocument.load(sheetsToPdf([{ table: wide, header: 0 }], options, fonts))).getPageCount()).toBeGreaterThan(1);
  });
});
