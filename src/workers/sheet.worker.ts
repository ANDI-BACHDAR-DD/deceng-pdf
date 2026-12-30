import { readCsv, readWorkbook, type NumberStyle, type SheetHead, type SheetTable } from "@/lib/sheet/table";
import { sheetsToPdf, type Fonts, type SheetOptions } from "@/lib/sheet/to-pdf";

export type SheetJob =
  | { type: "read"; name: string; bytes: Uint8Array<ArrayBuffer>; csv: boolean; numbers: NumberStyle }
  /** `sheets` are the places of the tables to print, each with the row that holds the names of its columns. */
  | { type: "build"; sheets: { index: number; header: number }[]; options: SheetOptions; fonts: Fonts; rows: number | null };
export type SheetReply = { id: number; ok: true; result: SheetHead[] | Uint8Array<ArrayBuffer> } | { id: number; ok: false; message: string };

declare const self: { onmessage: ((event: MessageEvent<{ id: number; job: SheetJob }>) => void) | null; postMessage: (message: SheetReply, transfer?: Transferable[]) => void };

/** The tables stay here between jobs. A large workbook would take longer to copy back and forth than to print. */
let tables: SheetTable[] = [];

self.onmessage = ({ data: { id, job } }) => {
  try {
    if (job.type === "read") {
      tables = job.csv ? readCsv(job.name, job.bytes) : readWorkbook(job.bytes, job.numbers);
      if (tables.length === 0) throw new Error("This file has no table to print.");
      return self.postMessage({ id, ok: true, result: tables.map((table) => ({ ...table, rows: table.rows.slice(0, 300), total: table.rows.length })) });
    }
    const parts = job.sheets.map(({ index, header }) => {
      const table = tables[index]!;
      return { header, table: job.rows === null ? table : { ...table, rows: table.rows.slice(0, job.rows) } };
    });
    const partial = parts.some(({ table }, i) => table.rows.length < tables[job.sheets[i]!.index]!.rows.length);
    const bytes = sheetsToPdf(parts, job.options, job.fonts, partial);
    self.postMessage({ id, ok: true, result: bytes }, [bytes.buffer]);
  } catch (problem) {
    const message = problem instanceof Error ? problem.message : "";
    const text = /password|encrypt/i.test(message) ? "This workbook is locked with a password. Save a copy without one in Excel first." : message.startsWith("This") ? message : "This file can't be read. It may be damaged.";
    self.postMessage({ id, ok: false, message: text });
  }
};
