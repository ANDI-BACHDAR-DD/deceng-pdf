import { degrees, PDFDocument, type PDFPage } from "pdf-lib";

type Bytes = Uint8Array<ArrayBuffer>;

/** One page of the result: which file it comes from, which page of it, counted from 0, and quarter turns clockwise. */
export interface PagePick {
  source: number;
  page: number;
  turns: number;
}

/**
 * Builds one PDF per group. Pages are copied as they are, so text stays text and nothing is compressed again. Pages of one file are copied
 * in one go, because fonts and pictures that they share are then stored once.
 */
export async function assemble(files: readonly Uint8Array[], groups: readonly (readonly PagePick[])[], onGroup?: (done: number) => void): Promise<Bytes[]> {
  const opened = new Map<number, PDFDocument>();
  const results: Bytes[] = [];
  for (const group of groups) {
    if (group.length === 0) throw new Error("Choose at least one page.");
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.setProducer("Deceng PDF");
    const pages: PDFPage[] = new Array(group.length);
    for (const source of new Set(group.map((pick) => pick.source))) {
      let from = opened.get(source);
      if (!from) opened.set(source, (from = await PDFDocument.load(files[source]!, { updateMetadata: false })));
      const places = group.flatMap((pick, index) => (pick.source === source ? [index] : []));
      const copies = await pdf.copyPages(from, places.map((index) => group[index]!.page));
      copies.forEach((copy, i) => {
        pages[places[i]!] = copy;
      });
    }
    pages.forEach((page, index) => {
      const turns = group[index]!.turns;
      if (turns % 4 !== 0) page.setRotation(degrees((((page.getRotation().angle + turns * 90) % 360) + 360) % 360));
      pdf.addPage(page);
    });
    results.push((await pdf.save({ objectsPerTick: Infinity })) as Bytes);
    onGroup?.(results.length);
  }
  return results;
}

/** "1-3, 4-10" gives two files. Nothing typed gives one file for every page. */
export function splitRanges(text: string, total: number, parse: (part: string, total: number) => { ok: true; pages: number[] } | { ok: false; error: string }): { ok: true; groups: number[][] } | { ok: false; error: string } {
  const parts = text.split(/[,;]/).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return { ok: true, groups: Array.from({ length: total }, (_, index) => [index + 1]) };
  const groups: number[][] = [];
  for (const part of parts) {
    const result = parse(part, total);
    if (!result.ok) return result;
    groups.push(result.pages);
  }
  return { ok: true, groups };
}
