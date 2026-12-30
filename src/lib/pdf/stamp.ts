import fontkit from "@pdf-lib/fontkit";
import { concatTransformationMatrix, degrees, PDFDocument, popGraphicsState, pushGraphicsState, rgb, type PDFPage } from "pdf-lib";

type Bytes = Uint8Array<ArrayBuffer>;

/** A signature on a page. Place and size are shares of the page as the reader sees it, counted from its upper left corner. */
export interface Placement {
  picture: number;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Watermark {
  text: string;
  /** Height of the letters as a share of the page width, so that it looks the same on every paper. */
  size: number;
  opacity: number;
  color: string;
  tiled: boolean;
}

export const ANGLE = 35;

export interface Spot {
  /** Middle of the text, from the upper left corner of the page. */
  x: number;
  y: number;
}

/**
 * Where the watermark goes. The preview and the PDF both ask this function, so they can't differ.
 * `textWidth` is the width of the text at a size of 1. A single line that is too long for the page is made smaller.
 */
export function watermarkSpots(page: { width: number; height: number }, mark: Pick<Watermark, "size" | "tiled">, textWidth: number): { size: number; spots: Spot[] } {
  const angle = (ANGLE * Math.PI) / 180;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  let size = mark.size * page.width;
  if (!mark.tiled) {
    // The longest line at this angle that stays on the page.
    const room = Math.min(page.width / cos, page.height / sin) * 0.94;
    size = Math.min(size, room / textWidth);
    return { size, spots: [{ x: page.width / 2, y: page.height / 2 }] };
  }
  const width = textWidth * size;
  const stepX = width + size * 2.5;
  const stepY = size * 4.6;
  const reach = Math.hypot(page.width, page.height) / 2 + width / 2;
  const spots: Spot[] = [];
  const rows = Math.ceil(reach / stepY);
  const columns = Math.ceil(reach / stepX) + 1;
  for (let row = -rows; row <= rows; row += 1) {
    for (let column = -columns; column <= columns; column += 1) {
      const along = (column + (row % 2 === 0 ? 0 : 0.5)) * stepX;
      const across = row * stepY;
      const x = page.width / 2 + along * cos + across * sin;
      const y = page.height / 2 - along * sin + across * cos;
      const [halfX, halfY] = [(width * cos + size * sin) / 2, (width * sin + size * cos) / 2];
      if (x + halfX > 0 && x - halfX < page.width && y + halfY > 0 && y - halfY < page.height) spots.push({ x, y });
    }
  }
  return { size, spots };
}

type Matrix = [number, number, number, number, number, number];

/** Size of a page as the reader sees it, and the map from there to the coordinates of the page, which may be turned or cropped. */
export function visiblePage(page: PDFPage): { width: number; height: number; matrix: Matrix } {
  const { x, y, width, height } = page.getCropBox();
  switch (((page.getRotation().angle % 360) + 360) % 360) {
    case 90:
      return { width: height, height: width, matrix: [0, 1, -1, 0, x + width, y] };
    case 180:
      return { width, height, matrix: [-1, 0, 0, -1, x + width, y + height] };
    case 270:
      return { width: height, height: width, matrix: [0, -1, 1, 0, x, y + height] };
    default:
      return { width, height, matrix: [1, 0, 0, 1, x, y] };
  }
}

export function hexColor(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** Letters that the typeface of watermarks doesn't have, such as emoji and Arabic. */
export function missingLetters(text: string): string[] {
  return [...new Set(text.match(/[^\u0020-\u007e\u00a0-\u024f\u0370-\u03ff\u0400-\u045f\u1e00-\u1eff\u2010-\u2027\u2030-\u203a\u20a0-\u20bf\u2116\u2122\u2190-\u2193\u2212]/gu) ?? [])];
}

export async function stampPdf(source: Uint8Array, pictures: readonly Uint8Array[], places: readonly Placement[], watermark: Watermark | null, font: Uint8Array): Promise<Bytes> {
  const pdf = await PDFDocument.load(source, { updateMetadata: false });
  const pages = pdf.getPages();
  const text = watermark?.text.trim() ?? "";
  if (watermark && text) {
    pdf.registerFontkit(fontkit);
    // Whole, since the subsets that this library makes of Inter lack most letters. The file with the font is small already.
    const face = await pdf.embedFont(font, { subset: false });
    const textWidth = face.widthOfTextAtSize(text, 1000) / 1000;
    const color = rgb(...hexColor(watermark.color));
    const angle = (ANGLE * Math.PI) / 180;
    for (const page of pages) {
      const seen = visiblePage(page);
      const { size, spots } = watermarkSpots(seen, watermark, textWidth);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...seen.matrix));
      for (const spot of spots) {
        // From the middle of the text to where its first letter stands. Capitals are about 0.72 of the size high.
        const [back, down] = [(textWidth * size) / 2, size * 0.36];
        page.drawText(text, {
          x: spot.x - back * Math.cos(angle) + down * Math.sin(angle),
          y: seen.height - spot.y - back * Math.sin(angle) - down * Math.cos(angle),
          size,
          font: face,
          color,
          opacity: watermark.opacity,
          rotate: degrees(ANGLE),
        });
      }
      page.pushOperators(popGraphicsState());
    }
  }
  const embedded = await Promise.all(pictures.map((picture) => pdf.embedPng(picture)));
  for (const place of places) {
    const page = pages[place.page];
    const picture = embedded[place.picture];
    if (!page || !picture) continue;
    const seen = visiblePage(page);
    const height = place.height * seen.height;
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...seen.matrix));
    page.drawImage(picture, { x: place.x * seen.width, y: seen.height - place.y * seen.height - height, width: place.width * seen.width, height });
    page.pushOperators(popGraphicsState());
  }
  return (await pdf.save({ updateFieldAppearances: false, objectsPerTick: Infinity })) as Bytes;
}
