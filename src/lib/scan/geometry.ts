/** Plane geometry of a photographed page. All functions are pure, so the tests can check them against known answers. */
export interface Point {
  x: number;
  y: number;
}

/** Top left, top right, bottom right, bottom left, as seen on the paper. */
export type Quad = readonly [Point, Point, Point, Point];

/** Row by row, with the last entry fixed at 1. */
export type Homography = readonly [number, number, number, number, number, number, number, number, 1];

export function rectangle(width: number, height: number): Quad {
  return [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
}

/**
 * The projective map that takes each corner of `from` to the same corner of `to`.
 * Four pairs of points give eight linear equations for its eight unknowns, solved by elimination with pivoting.
 */
export function solveHomography(from: Quad, to: Quad): Homography {
  const rows: number[][] = [];
  for (let i = 0; i < 4; i += 1) {
    const { x, y } = from[i] as Point;
    const { x: u, y: v } = to[i] as Point;
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let column = 0; column < 8; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < 8; row += 1) if (Math.abs(rows[row]![column]!) > Math.abs(rows[pivot]![column]!)) pivot = row;
    if (Math.abs(rows[pivot]![column]!) < 1e-10) throw new RangeError("The four corners do not span a page.");
    [rows[column], rows[pivot]] = [rows[pivot]!, rows[column]!];
    const base = rows[column]!;
    for (let row = 0; row < 8; row += 1) {
      if (row === column) continue;
      const factor = rows[row]![column]! / base[column]!;
      if (factor !== 0) for (let k = column; k < 9; k += 1) rows[row]![k]! -= factor * base[k]!;
    }
  }
  const [a, b, c, d, e, f, g, h] = rows.map((row, i) => row[8]! / row[i]!) as [number, number, number, number, number, number, number, number];
  return [a, b, c, d, e, f, g, h, 1];
}

export function project(h: Homography, { x, y }: Point): Point {
  const w = h[6] * x + h[7] * y + 1;
  return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The size of the straightened page: the longer of each pair of opposite edges, because the shorter one lost detail to distance. */
export function pageSize(quad: Quad): { width: number; height: number } {
  const [tl, tr, br, bl] = quad;
  return { width: Math.max(distance(tl, tr), distance(bl, br)), height: Math.max(distance(tl, bl), distance(tr, br)) };
}

/**
 * The true proportions of a sheet seen at an angle. The far edge looks shorter and the depth is squeezed, so edges measured in the photo
 * mislead: an A4 page photographed from the front of the desk comes out too short. A lens that is not cropped has its center in the
 * middle of the photo, and with that the four corners give away both the focal length and the shape of the sheet
 * (Zhang and He, "Whiteboard scanning and image enhancement", 2007). Returns width divided by height, or null where the corners
 * don't fit a real camera, as in a photo that was cropped.
 */
export function trueRatio(quad: Quad, frame: { width: number; height: number }): number | null {
  type Vector = readonly [number, number, number];
  const unit = Math.max(frame.width, frame.height);
  const [m1, m2, m4, m3] = quad.map(({ x, y }) => [(x - frame.width / 2) / unit, (y - frame.height / 2) / unit, 1]) as unknown as [Vector, Vector, Vector, Vector];
  const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3);
  const k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2);
  const n2 = m2.map((value, i) => k2 * value - m1[i]!) as unknown as Vector;
  const n3 = m3.map((value, i) => k3 * value - m1[i]!) as unknown as Vector;
  // How strongly each pair of edges runs together. Where one pair is parallel, the focal length can't be told, and hardly matters.
  let focal2 = 0;
  if (Math.abs(n2[2]) > 0.02 && Math.abs(n3[2]) > 0.02) {
    focal2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
    // From a wide angle to a long lens. Anything else is not a camera.
    if (!(focal2 > 0.16 && focal2 < 25)) focal2 = 0;
  }
  // Most phone cameras see about as far as the long side of the photo is wide, times 0.75.
  if (focal2 === 0) focal2 = 0.75 ** 2;
  const length2 = (n: Vector) => (n[0] ** 2 + n[1] ** 2) / focal2 + n[2] ** 2;
  const ratio = Math.sqrt(length2(n2) / length2(n3));
  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

/** The size of the straightened page in its true proportions, at the resolution of its better seen side. */
export function sheetSize(quad: Quad, frame: { width: number; height: number }): { width: number; height: number } {
  const seen = pageSize(quad);
  const ratio = trueRatio(quad, frame);
  const change = ratio === null ? 1 : ratio / (seen.width / seen.height);
  // A sheet that is still readable is never squeezed by more than this. Beyond it, the corners are not those of a flat sheet.
  if (ratio === null || change > 1.7 || change < 1 / 1.7) return seen;
  return change >= 1 ? { width: seen.width * change, height: seen.height } : { width: seen.width, height: seen.height / change };
}

/** Moves every corner a little towards the middle, to leave the edge of the table outside. */
export function shrink(quad: Quad, share: number): Quad {
  const middle = { x: quad.reduce((sum, { x }) => sum + x, 0) / 4, y: quad.reduce((sum, { y }) => sum + y, 0) / 4 };
  return quad.map(({ x, y }) => ({ x: x + (middle.x - x) * share, y: y + (middle.y - y) * share })) as unknown as Quad;
}

export function area(quad: Quad): number {
  let sum = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = quad[i] as Point;
    const b = quad[(i + 1) % 4] as Point;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

/** True when the corners run clockwise around a shape without dents, which is the only way paper can look. */
export function isPage(quad: Quad): boolean {
  for (let i = 0; i < 4; i += 1) {
    const a = quad[i] as Point;
    const b = quad[(i + 1) % 4] as Point;
    const c = quad[(i + 2) % 4] as Point;
    if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 1e-9) return false;
  }
  return true;
}

/** Turns the page a quarter clockwise by starting to count from another corner. No pixel is touched. */
export function turn(quad: Quad): Quad {
  return [quad[3], quad[0], quad[1], quad[2]];
}

export function scale(quad: Quad, x: number, y: number): Quad {
  return quad.map((point) => ({ x: point.x * x, y: point.y * y })) as unknown as Quad;
}

export function inset(width: number, height: number, share: number): Quad {
  const dx = width * share;
  const dy = height * share;
  return [{ x: dx, y: dy }, { x: width - dx, y: dy }, { x: width - dx, y: height - dy }, { x: dx, y: height - dy }];
}
