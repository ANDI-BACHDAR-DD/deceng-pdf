export type PageRange = { ok: true; pages: number[] } | { ok: false; error: string };

/**
 * Reads "1-3, 5, 8-10" into page numbers. Nothing typed means every page. "7-" runs to the end, and "5-3" counts down, because
 * somebody who writes that wants the pages in that order. A page named twice comes once, at its first place.
 */
export function parsePageRange(text: string, total: number): PageRange {
  if (text.trim() === "") return { ok: true, pages: Array.from({ length: total }, (_, index) => index + 1) };
  const pages = new Set<number>();
  for (const raw of text.split(/[,;]/)) {
    const part = raw.trim();
    if (part === "") continue;
    const match = /^(\d{1,6})(?:\s*[-–—]\s*(\d{1,6})?)?$/.exec(part);
    if (!match) return { ok: false, error: `“${part}” isn't a page or a range. Write it like 1-3, 5.` };
    const from = Number(match[1]);
    const to = match[2] !== undefined ? Number(match[2]) : /[-–—]/.test(part) ? total : from;
    for (const page of [from, to]) {
      if (page < 1) return { ok: false, error: "Pages start at 1." };
      if (page > total) return { ok: false, error: total === 1 ? "This PDF has only one page." : `This PDF ends at page ${total}.` };
    }
    const step = from <= to ? 1 : -1;
    for (let page = from; page !== to + step; page += step) pages.add(page);
  }
  return pages.size > 0 ? { ok: true, pages: [...pages] } : { ok: false, error: "Name at least one page." };
}

/** The shortest way to write a set of pages, in ascending order: [1, 2, 3, 5] becomes "1-3, 5". */
export function formatPageRange(pages: Iterable<number>): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let end = i;
    while (sorted[end + 1] === sorted[end]! + 1) end += 1;
    parts.push(end === i ? `${sorted[i]}` : end === i + 1 ? `${sorted[i]}, ${sorted[end]}` : `${sorted[i]}-${sorted[end]}`);
    i = end + 1;
  }
  return parts.join(", ");
}
