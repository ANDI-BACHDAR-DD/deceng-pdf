import { jsPDF } from "jspdf";
import autoTable, { type CellInput, type RowInput, type Styles } from "jspdf-autotable";
import { planColumns } from "./columns";
import { linesAbove, type Cell, type SheetTable } from "./table";

export type SheetPaper = "a4" | "f4" | "legal" | "a3";
export type SheetTheme = "academic" | "slate" | "grid";

export interface SheetOptions {
  paper: SheetPaper;
  orientation: "landscape" | "portrait";
  theme: SheetTheme;
  title: string;
  wide: "shrink" | "split";
}

/** One table of the PDF. `header` is the index of the row with the names of the columns, or -1. */
export interface SheetPart {
  table: SheetTable;
  header: number;
}

/** Regular and bold TrueType files. */
export interface Fonts {
  regular: Uint8Array;
  bold: Uint8Array;
}

/** Short side first, in millimeters. F4 is the everyday paper of Indonesian offices. */
export const PAPERS: Record<SheetPaper, [number, number]> = { a4: [210, 297], f4: [215, 330], legal: [215.9, 355.6], a3: [297, 420] };

const MARGIN = 14;
const PADDING = 1.6;
const MM_PER_POINT = 25.4 / 72;

type Rgb = [number, number, number];
const LOOK: Record<SheetTheme, { head: Partial<Styles>; body: Partial<Styles>; stripe: Partial<Styles>; ink: Rgb }> = {
  academic: { head: { fontStyle: "bold", lineColor: [20, 20, 25], lineWidth: { top: 0.4, bottom: 0.2 } }, body: {}, stripe: {}, ink: [20, 20, 25] },
  slate: { head: { fontStyle: "bold", fillColor: [30, 41, 59], textColor: [255, 255, 255] }, body: { lineColor: [226, 232, 240], lineWidth: { bottom: 0.1 } }, stripe: { fillColor: [244, 246, 250] }, ink: [30, 41, 59] },
  grid: { head: { fontStyle: "bold", lineColor: [0, 0, 0], lineWidth: 0.2 }, body: { lineColor: [0, 0, 0], lineWidth: 0.1 }, stripe: {}, ink: [0, 0, 0] },
};

function base64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

const asCell = (cell: Cell): CellInput => ({ content: cell.text, colSpan: cell.span, styles: { halign: cell.number ? "right" : "left" } });

/** `partial` is for the preview, which holds only the first rows and so can't know the number of pages. */
export function sheetsToPdf(parts: readonly SheetPart[], options: SheetOptions, fonts: Fonts, partial = false): Uint8Array<ArrayBuffer> {
  if (parts.length === 0) throw new Error("This file has no table to print.");
  const pdf = new jsPDF({ unit: "mm", format: PAPERS[options.paper], orientation: options.orientation, compress: true, putOnlyUsedFonts: true });
  pdf.addFileToVFS("regular.ttf", base64(fonts.regular));
  pdf.addFileToVFS("bold.ttf", base64(fonts.bold));
  pdf.addFont("regular.ttf", "Inter", "normal");
  pdf.addFont("bold.ttf", "Inter", "bold");
  const title = options.title.trim();
  pdf.setProperties({ title: title || "Table", creator: "Deceng PDF" });
  const look = LOOK[options.theme];
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const available = width - MARGIN * 2;

  parts.forEach(({ table, header }, index) => {
    if (index > 0) pdf.addPage();
    let top = MARGIN;
    const write = (text: string, size: number, style: "normal" | "bold", color: Rgb) => {
      pdf.setFont("Inter", style).setFontSize(size).setTextColor(...color);
      for (const line of pdf.splitTextToSize(text, available) as string[]) {
        top += size * MM_PER_POINT * 1.05;
        pdf.text(line, MARGIN, top);
        top += size * MM_PER_POINT * 0.3;
      }
    };
    if (index === 0 && title) write(title, 15, "bold", look.ink);
    if (parts.length > 1) write(table.name, 11, "bold", look.ink);
    // What stands above the names of the columns belongs to the sheet as a whole.
    for (const line of linesAbove(table.rows, header)) if (index > 0 || line !== title) write(line, 9, "normal", [90, 96, 112]);
    if (top > MARGIN) top += 4;

    const names = header >= 0 ? table.rows[header]! : null;
    const body = table.rows.slice(header + 1);
    pdf.setFont("Inter", "bold").setFontSize(10);
    // Bold runs wider than regular. Measured with bold, both fit.
    const known = new Map<string, number>();
    const measure = (text: string) => {
      let size = known.get(text);
      if (size === undefined) known.set(text, (size = pdf.getTextWidth(text) / 10));
      return size;
    };
    const plan = planColumns(names ? [names, ...body] : body, table.columns, { available, padding: PADDING, measure, wide: options.wide });

    // Names of number columns stand on the right too, above their numbers.
    const numeric = Array.from({ length: table.columns }, () => ({ numbers: 0, words: 0 }));
    for (const row of body.slice(0, 200)) {
      let at = 0;
      for (const cell of row) {
        const column = numeric[at];
        if (column && cell.text) column[cell.number ? "numbers" : "words"] += 1;
        at += cell.span;
      }
    }
    let at = 0;
    const head: RowInput[] = names
      ? [names.map((cell) => {
          const column = numeric[at]!;
          at += cell.span;
          return { content: cell.text, colSpan: cell.span, styles: { halign: cell.span > 1 ? "center" : column.numbers > column.words ? "right" : "left" } } satisfies CellInput;
        })]
      : [];

    autoTable(pdf, {
      head,
      body: body.map((row) => row.map(asCell)),
      startY: top,
      margin: { top: MARGIN, bottom: MARGIN + 5, left: MARGIN, right: MARGIN },
      theme: "plain",
      tableWidth: plan.split ? "auto" : plan.widths.reduce((sum, value) => sum + value, 0),
      styles: { font: "Inter", fontSize: plan.fontSize, cellPadding: { horizontal: PADDING, vertical: Math.max(0.9, plan.fontSize * 0.16) }, textColor: look.ink, overflow: "linebreak", valign: "middle" },
      headStyles: { valign: "bottom", ...look.head },
      bodyStyles: look.body,
      alternateRowStyles: look.stripe,
      columnStyles: Object.fromEntries(plan.widths.map((value, column) => [column, { cellWidth: value }])),
      rowPageBreak: "avoid",
      horizontalPageBreak: plan.split,
      horizontalPageBreakRepeat: plan.split ? 0 : undefined,
      didDrawPage: ({ table: drawn, cursor }) => {
        if (options.theme !== "academic" || !cursor) return;
        const used = plan.split ? available : drawn.columns.reduce((sum, column) => sum + column.width, 0);
        pdf.setDrawColor(...look.ink).setLineWidth(0.4).line(MARGIN, cursor.y, MARGIN + used, cursor.y);
      },
    });
  });

  const pages = pdf.getNumberOfPages();
  pdf.setFont("Inter", "normal").setFontSize(8).setTextColor(110, 116, 132);
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    pdf.text(partial ? `Page ${page}` : `Page ${page} of ${pages}`, width - MARGIN, height - 9, { align: "right" });
  }
  return new Uint8Array(pdf.output("arraybuffer"));
}
