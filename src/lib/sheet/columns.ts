import type { Cell } from "./table";

export interface ColumnPlan {
  fontSize: number;
  widths: number[];
  /** The columns don't fit beside each other, even in small print. They go on over the next pages. */
  split: boolean;
}

export interface ColumnOptions {
  /** Room between the margins, in millimeters like everything here. */
  available: number;
  padding: number;
  /** Width of a text at a font size of one point. */
  measure: (text: string) => number;
  wide: "shrink" | "split";
}

export const LARGEST = 9;
export const SMALLEST = 5.5;
/** Below this, wrapping a cell onto two lines reads better than making everything smaller. */
const COMFORTABLE = 8;
const WIDEST_COLUMN = 90;

/** The strings that decide how wide a column has to be: a sample from the top, and the longest of all. */
function telling(rows: readonly Cell[][], columns: number): string[][] {
  const found = Array.from({ length: columns }, () => ({ sample: new Set<string>(), longest: "" }));
  rows.forEach((row, index) => {
    let at = 0;
    for (const cell of row) {
      const column = found[at];
      if (cell.span === 1 && column && cell.text !== "") {
        if (index < 400) column.sample.add(cell.text);
        if (cell.text.length > column.longest.length) column.longest = cell.text;
      }
      at += cell.span;
    }
  });
  return found.map(({ sample, longest }) => [...sample.add(longest)]);
}

/** Font size and widths for a table, so that it fills the page and stays readable. */
export function planColumns(rows: readonly Cell[][], columns: number, { available, padding, measure, wide }: ColumnOptions): ColumnPlan {
  const texts = telling(rows, columns);
  const full = texts.map((list) => Math.max(0, ...list.flatMap((text) => text.split("\n")).map(measure)));
  const word = texts.map((list) => Math.max(0, ...list.flatMap((text) => text.split(/\s+/)).map(measure)));
  const at = (sizes: number[], font: number) => sizes.map((size) => Math.min(WIDEST_COLUMN, size * font + padding * 2 + 0.4));
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

  if (wide === "split") {
    const widths = at(full, COMFORTABLE).map((width) => Math.min(width, available * 0.6));
    if (sum(widths) > available) return { fontSize: COMFORTABLE, widths, split: true };
  }
  for (let font = LARGEST; font >= SMALLEST; font -= 0.5) {
    const natural = at(full, font);
    const total = sum(natural);
    if (total <= available) {
      // A table that nearly fills the page is stretched to its margins. A narrow one keeps its shape.
      const factor = total > available * 0.55 ? available / total : 1;
      return { fontSize: font, widths: natural.map((width) => width * factor), split: false };
    }
    if (font > COMFORTABLE) continue;
    const least = at(word, font);
    const spare = available - sum(least);
    if (spare < 0) continue;
    // Every column gets room for its longest word. What is left goes to those that have the most to say.
    const wish = natural.map((width, index) => Math.max(0, width - least[index]!));
    const wishes = sum(wish) || 1;
    return { fontSize: font, widths: least.map((width, index) => width + (spare * wish[index]!) / wishes), split: false };
  }
  return { fontSize: SMALLEST, widths: at(full, SMALLEST).map((width) => Math.min(width, available * 0.6)), split: true };
}
