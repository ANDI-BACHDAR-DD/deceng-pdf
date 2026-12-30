export type PaperSize = "a4" | "letter" | "fit";
export type Orientation = "auto" | "portrait" | "landscape";

export interface LayoutOptions {
  paper: PaperSize;
  orientation: Orientation;
  marginMm: number;
}

/** PDF measures in points: 72 to the inch. */
export const POINTS_PER_MM = 72 / 25.4;
export const PAPER: Record<Exclude<PaperSize, "fit">, { width: number; height: number }> = {
  a4: { width: 210 * POINTS_PER_MM, height: 297 * POINTS_PER_MM },
  letter: { width: 612, height: 792 },
};

export interface Placement {
  page: { width: number; height: number };
  /** Lower left corner and size of the picture on the page, as PDF counts: from the bottom up. */
  image: { x: number; y: number; width: number; height: number };
}

/**
 * Centers a picture on its page, as large as the margins allow, without distorting it. With "fit" the page takes the proportions of the
 * picture, and the picture gets the long side of an A4 sheet, so that a stack of mixed photos still prints at one scale.
 */
export function place(picture: { width: number; height: number }, { paper, orientation, marginMm }: LayoutOptions): Placement {
  const margin = marginMm * POINTS_PER_MM;
  if (paper === "fit") {
    const factor = PAPER.a4.height / Math.max(picture.width, picture.height);
    const width = picture.width * factor;
    const height = picture.height * factor;
    return { page: { width: width + margin * 2, height: height + margin * 2 }, image: { x: margin, y: margin, width, height } };
  }
  const sheet = PAPER[paper];
  const wide = orientation === "landscape" || (orientation === "auto" && picture.width > picture.height);
  const page = wide ? { width: sheet.height, height: sheet.width } : sheet;
  const factor = Math.min((page.width - margin * 2) / picture.width, (page.height - margin * 2) / picture.height);
  const width = picture.width * factor;
  const height = picture.height * factor;
  return { page: { ...page }, image: { x: (page.width - width) / 2, y: (page.height - height) / 2, width, height } };
}

/** How far a scan may be off the proportions of the paper and still count as a sheet of that paper. */
const TOLERANCE = 0.06;

/**
 * Hand-placed corners leave a scan a few percent off the true shape of the sheet, which would print as thin white strips.
 * A scan that is close to the chosen paper is set to its exact proportions. Anything else, such as an ID card, keeps its own.
 */
export function snapToPaper(size: { width: number; height: number }, paper: PaperSize): { width: number; height: number } {
  if (paper === "fit") return size;
  const ratio = PAPER[paper].height / PAPER[paper].width;
  const own = Math.max(size.width, size.height) / Math.min(size.width, size.height);
  if (Math.abs(own / ratio - 1) > TOLERANCE) return size;
  return size.height >= size.width ? { width: Math.round(size.height / ratio), height: size.height } : { width: size.width, height: Math.round(size.width / ratio) };
}
