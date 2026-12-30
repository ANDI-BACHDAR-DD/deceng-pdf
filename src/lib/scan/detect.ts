import { area, isPage, scale, shrink, type Point, type Quad } from "./geometry";
import { boxMean, luminance, type Pixels } from "./pixels";

/** The brightness that separates dark from light best (Otsu, 1979). */
function otsu(gray: ArrayLike<number>): number {
  const counts = new Float64Array(256);
  let sum = 0;
  for (let i = 0; i < gray.length; i += 1) {
    const level = Math.round(gray[i]!);
    counts[level]! += 1;
    sum += level;
  }
  let below = 0;
  let belowSum = 0;
  let best = 0;
  let threshold = 127;
  for (let level = 0; level < 256; level += 1) {
    below += counts[level]!;
    belowSum += level * counts[level]!;
    const above = gray.length - below;
    if (below === 0 || above === 0) continue;
    const gap = belowSum / below - (sum - belowSum) / above;
    const score = below * above * gap * gap;
    if (score > best) {
      best = score;
      threshold = level;
    }
  }
  return threshold;
}

/**
 * Looks for a light sheet on a darker ground, and returns its corners in pixels of `source`, or null when there is no clear answer.
 * It is meant for a small copy of the photo (200 to 500 pixels): the corners only have to be a good start for the handles.
 */
export function findPage(source: Pixels): Quad | null {
  const { width, height } = source;
  const gray = boxMean(luminance(source), width, height, 1);
  const threshold = otsu(gray);
  const seen = new Uint8Array(gray.length);
  const stack = new Int32Array(gray.length);
  let largest: { size: number; corners: Quad } | null = null;

  for (let start = 0; start < gray.length; start += 1) {
    if (seen[start] || gray[start]! <= threshold) continue;
    let size = 0;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    // The corners of a sheet are its outermost points along the two diagonals.
    let tl: Point = { x: width, y: height };
    let br: Point = { x: -1, y: -1 };
    let tr: Point = { x: -1, y: height };
    let bl: Point = { x: width, y: -1 };
    while (top > 0) {
      const at = stack[--top]!;
      const x = at % width;
      const y = (at - x) / width;
      size += 1;
      if (x + y < tl.x + tl.y) tl = { x, y };
      if (x + y > br.x + br.y) br = { x, y };
      if (x - y > tr.x - tr.y) tr = { x, y };
      if (x - y < bl.x - bl.y) bl = { x, y };
      for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
        if (next < 0 || next >= gray.length || seen[next] || gray[next]! <= threshold) continue;
        seen[next] = 1;
        stack[top++] = next;
      }
    }
    // Pixel positions are centers. The sheet reaches half a pixel further.
    if (!largest || size > largest.size) largest = { size, corners: [tl, { x: tr.x + 1, y: tr.y }, { x: br.x + 1, y: br.y + 1 }, { x: bl.x, y: bl.y + 1 }] };
  }

  if (!largest || !isPage(largest.corners)) return null;
  const covered = area(largest.corners);
  const frame = width * height;
  // Too small to be the subject, or filling the photo already, or a light patch that is not shaped like a sheet.
  if (covered < frame * 0.12 || covered > frame * 0.97 || largest.size < covered * 0.72) return null;
  return largest.corners;
}

/** The same, as shares of width and height, which do not depend on the size of the copy. */
export function findPageShares(source: Pixels): Quad | null {
  const found = findPage(source);
  return found ? scale(shrink(found, 0.014), 1 / source.width, 1 / source.height) : null;
}
