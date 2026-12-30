import Papa from "papaparse";
import * as XLSX from "xlsx";

export interface Cell {
  text: string;
  /** Numbers stand on the right, so that their digits line up. */
  number: boolean;
  /** Columns that the cell covers. Cells under a wide one are left out of their row. */
  span: number;
}

export interface SheetTable {
  name: string;
  rows: Cell[][];
  columns: number;
  /** Rows that did not fit into the limit. */
  dropped: number;
}

/** The top of a table for the screen, with the number of rows that it really has. */
export type SheetHead = SheetTable & { total: number };

/** How numbers and short dates are written: 1,234.5 and 12/31/26, or 1.234,5 and 31/12/2026. */
export type NumberStyle = "point" | "comma";

export const MAX_ROWS = 50_000;
export const MAX_COLUMNS = 200;

const blank = (): Cell => ({ text: "", number: false, span: 1 });

/** 1,234.5 becomes 1.234,5. */
export function swapSeparators(text: string): string {
  return text.replace(/[.,]/g, (mark) => (mark === "." ? "," : "."));
}

/** Cuts away empty rows and columns around the table. */
export function trimTable(name: string, rows: Cell[][]): SheetTable {
  let columns = 0;
  let first = Infinity;
  for (const row of rows) {
    let at = 0;
    for (const cell of row) {
      if (cell.text !== "") {
        columns = Math.max(columns, at + cell.span);
        first = Math.min(first, at);
      }
      at += cell.span;
    }
  }
  if (columns === 0) return { name, rows: [], columns: 0, dropped: 0 };
  let last = rows.length;
  while (last > 0 && rows[last - 1]!.every((cell) => cell.text === "")) last -= 1;
  let start = 0;
  while (start < last && rows[start]!.every((cell) => cell.text === "")) start += 1;
  columns = Math.min(columns, first + MAX_COLUMNS);

  const kept = rows.slice(start, Math.min(last, start + MAX_ROWS)).map((row) => {
    const out: Cell[] = [];
    let at = 0;
    for (const cell of row) {
      const from = Math.max(at, first);
      const to = Math.min(at + cell.span, columns);
      if (to > from) out.push({ ...cell, span: to - from });
      at += cell.span;
    }
    for (at = Math.max(at, first); at < columns; at += 1) out.push(blank());
    return out;
  });
  return { name, rows: kept, columns: columns - first, dropped: Math.max(0, last - start - MAX_ROWS) };
}

export function readWorkbook(bytes: Uint8Array, style: NumberStyle): SheetTable[] {
  // Format 14 is "the short date of this computer". The file doesn't say which one that is.
  const book = XLSX.read(bytes, { type: "array", dense: true, cellNF: true, cellStyles: true, cellFormula: false, cellHTML: false, dateNF: style === "comma" ? "dd/mm/yyyy" : undefined });
  return book.SheetNames.flatMap((name, index) => {
    if ((book.Workbook?.Sheets?.[index]?.Hidden ?? 0) !== 0) return [];
    const sheet = book.Sheets[name] as (XLSX.WorkSheet & { "!data"?: (XLSX.CellObject | undefined)[][] }) | undefined;
    const data = sheet?.["!data"];
    if (!sheet || !data) return [];
    const width = data.reduce((max, row) => Math.max(max, row?.length ?? 0), 0);
    const visible = Array.from({ length: width }, (_, column) => column).filter((column) => !sheet["!cols"]?.[column]?.hidden);
    const merged = new Map<string, XLSX.Range>();
    for (const range of sheet["!merges"] ?? []) merged.set(`${range.s.r}:${range.s.c}`, range);

    const rows: Cell[][] = [];
    for (let r = 0; r < data.length; r += 1) {
      if (sheet["!rows"]?.[r]?.hidden) continue;
      const row: Cell[] = [];
      for (let i = 0; i < visible.length; i += 1) {
        const column = visible[i]!;
        const cell = data[r]?.[column];
        const out = blank();
        if (cell && cell.t !== "z" && cell.v !== undefined) {
          out.text = (cell.w ?? String(cell.v)).trim();
          const date = cell.t === "d" || (typeof cell.z === "string" && XLSX.SSF.is_date(cell.z));
          out.number = cell.t === "n" && !date;
          if (out.number && style === "comma") out.text = swapSeparators(out.text);
        }
        const range = merged.get(`${r}:${column}`);
        if (range) {
          while (i + 1 < visible.length && visible[i + 1]! <= range.e.c) {
            out.span += 1;
            i += 1;
          }
        }
        row.push(out);
      }
      rows.push(row);
    }
    const table = trimTable(name, rows);
    return table.columns > 0 ? [table] : [];
  });
}

/** Text files say nothing about their encoding. Valid UTF-8 is UTF-8, and anything else comes from an older Excel. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Phone numbers and ID numbers are made of digits, but nobody adds them up. They stay on the left like any other name. */
export function looksNumeric(text: string): boolean {
  if (!/^[-+(]?\s?(?:(?:Rp|IDR|USD|EUR|SGD|RM|[$€£])\.?\s?)?\d[\d.,\s]*\d?\s?%?\)?$/.test(text)) return false;
  const digits = text.replace(/\D/g, "");
  if (/^0\d/.test(text) && !/^0[.,]/.test(text)) return false;
  return digits.length <= 15 && !(digits.length >= 11 && !/[.,]/.test(text));
}

export function readCsv(name: string, bytes: Uint8Array): SheetTable[] {
  const { data } = Papa.parse<string[]>(decodeText(bytes), { skipEmptyLines: "greedy" });
  const table = trimTable(name, data.map((row) => row.map((value) => ({ text: value.trim(), number: looksNumeric(value.trim()), span: 1 }))));
  return table.columns > 0 ? [table] : [];
}

/** The lines above the names of the columns, such as "Rekapitulasi Nilai" and "Semester Gasal 2026/2027". */
export function linesAbove(rows: readonly Cell[][], header: number): string[] {
  return rows.slice(0, Math.max(0, header)).map((row) => row.map((cell) => cell.text).filter(Boolean).join("   ")).filter(Boolean);
}

/**
 * The row with the names of the columns: the first one that is filled about as widely as the table and holds words. Reports often have a
 * title and a date above it. Returns -1 when there is none.
 */
export function guessHeader({ rows, columns }: Pick<SheetTable, "rows" | "columns">): number {
  const filled = (row: Cell[]) => row.filter((cell) => cell.text !== "").length;
  const widest = Math.max(0, ...rows.slice(0, 40).map(filled));
  for (let index = 0; index < Math.min(rows.length - 1, 15); index += 1) {
    const row = rows[index]!;
    const count = filled(row);
    if (count < Math.max(columns > 1 ? 2 : 1, widest * 0.6)) continue;
    const words = row.filter((cell) => cell.text !== "" && !cell.number).length;
    // A row of data this early means that the table starts without names.
    return words >= count * 0.7 ? index : -1;
  }
  return -1;
}
