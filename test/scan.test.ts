import { describe, expect, it } from "vitest";
import { findPageShares } from "@/lib/scan/detect";
import { area, inset, isPage, pageSize, project, rectangle, scale, sheetSize, shrink, solveHomography, trueRatio, turn, type Point, type Quad } from "@/lib/scan/geometry";
import { applyFilter, boxMean, fitSize, inkMask, packBits, pixels, warp, type Pixels } from "@/lib/scan/pixels";

const TILTED: Quad = [{ x: 120, y: 60 }, { x: 420, y: 95 }, { x: 470, y: 520 }, { x: 70, y: 480 }];
const close = (a: Point, b: Point, digits = 6) => {
  expect(a.x).toBeCloseTo(b.x, digits);
  expect(a.y).toBeCloseTo(b.y, digits);
};

function draw(width: number, height: number, color: (x: number, y: number) => readonly [number, number, number]): Pixels {
  const out = pixels(width, height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) out.data.set([...color(x, y), 255], (y * width + x) * 4);
  return out;
}
const at = ({ data, width }: Pixels, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];

describe("perspective matrix", () => {
  it("takes the corners of the page to the corners of the photo", () => {
    const h = solveHomography(rectangle(210, 297), TILTED);
    rectangle(210, 297).forEach((corner, i) => close(project(h, corner), TILTED[i]!));
  });
  it("is undone by the matrix in the other direction", () => {
    const there = solveHomography(rectangle(210, 297), TILTED);
    const back = solveHomography(TILTED, rectangle(210, 297));
    for (const point of [{ x: 0, y: 0 }, { x: 105, y: 148 }, { x: 33.3, y: 250.1 }]) close(project(back, project(there, point)), point);
  });
  it("keeps straight lines straight, and does not keep the middle in the middle", () => {
    const h = solveHomography(rectangle(1, 1), TILTED);
    const [a, m, b] = [{ x: 0, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 1, y: 0.5 }].map((point) => project(h, point)) as [Point, Point, Point];
    expect((b.x - a.x) * (m.y - a.y) - (b.y - a.y) * (m.x - a.x)).toBeCloseTo(0, 6);
    expect(Math.abs(m.x - (a.x + b.x) / 2)).toBeGreaterThan(0.5);
  });
  it("is plain scaling for a page seen from straight above", () => {
    const h = solveHomography(rectangle(100, 200), rectangle(300, 400));
    expect(h[6]).toBeCloseTo(0, 12);
    expect(h[7]).toBeCloseTo(0, 12);
    close(project(h, { x: 50, y: 50 }), { x: 150, y: 100 });
  });
  it("refuses corners on one line", () => {
    const line = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }] as unknown as Quad;
    expect(() => solveHomography(line, rectangle(1, 1))).toThrow(RangeError);
  });
});

/** A sheet of paper in front of a pinhole camera, tilted, turned and shifted: what a real photo of it looks like. */
function photograph(width: number, height: number, view: { tilt: number; pan: number; roll: number; focal: number; shift?: [number, number] }, frame = { width: 3000, height: 4000 }): Quad {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const [sx, cx, sy, cy, sz, cz] = [view.tilt, view.pan, view.roll].flatMap((angle) => [Math.sin(rad(angle)), Math.cos(rad(angle))]) as [number, number, number, number, number, number];
  const [dx, dy] = view.shift ?? [0, 0];
  return rectangle(width, height).map((corner) => {
    const [x0, y0] = [corner.x - width / 2, corner.y - height / 2];
    const [x1, y1] = [x0 * cz - y0 * sz, x0 * sz + y0 * cz];
    const [y2, z2] = [y1 * cx, y1 * sx];
    const [x3, z3] = [x1 * cy + z2 * sy, -x1 * sy + z2 * cy];
    const depth = z3 + 420;
    const f = view.focal * Math.max(frame.width, frame.height);
    return { x: frame.width / 2 + (f * (x3 + dx)) / depth, y: frame.height / 2 + (f * (y2 + dy)) / depth };
  }) as unknown as Quad;
}

describe("true proportions", () => {
  const frame = { width: 3000, height: 4000 };
  it.each([
    ["tilted back", { tilt: 35, pan: 0, roll: 0, focal: 0.75 }],
    ["tilted and turned", { tilt: 30, pan: 15, roll: 8, focal: 0.7 }],
    ["steep, off the middle", { tilt: 45, pan: -12, roll: -5, focal: 0.8, shift: [15, -20] as [number, number] }],
    ["from straight above", { tilt: 0, pan: 0, roll: 12, focal: 0.75 }],
  ])("of an A4 sheet are found when it is %s", (_, view) => {
    expect(trueRatio(photograph(210, 297, view), frame)! / (210 / 297)).toBeCloseTo(1, 1);
    const { width, height } = sheetSize(photograph(210, 297, view), frame);
    expect(Math.abs(height / width / (297 / 210) - 1)).toBeLessThan(0.04);
  });
  it("are far off when only the edges are measured, which is why this exists", () => {
    const { width, height } = pageSize(photograph(210, 297, { tilt: 45, pan: 0, roll: 0, focal: 0.75 }));
    expect(height / width).toBeLessThan(1.15);
  });
  it("of an ID card are not mistaken for a sheet of paper", () => {
    const { width, height } = sheetSize(photograph(85.6, 54, { tilt: 30, pan: 8, roll: 0, focal: 0.75 }), frame);
    expect(width / height).toBeCloseTo(85.6 / 54, 1);
  });
  it("fall back to the edges when the corners are no sheet in front of a camera", () => {
    const odd: Quad = [{ x: 10, y: 10 }, { x: 2900, y: 1500 }, { x: 2950, y: 1700 }, { x: 20, y: 3900 }];
    const { width, height } = sheetSize(odd, frame);
    expect(Number.isFinite(width / height)).toBe(true);
  });
  it("shrink towards the middle", () => expect(shrink(rectangle(100, 200), 0.1)[0]).toEqual({ x: 5, y: 10 }));
});

describe("corners", () => {
  it("make a page only in the right order and without a dent", () => {
    expect(isPage(TILTED)).toBe(true);
    expect(isPage([TILTED[1], TILTED[0], TILTED[2], TILTED[3]])).toBe(false);
    expect(isPage([TILTED[0], TILTED[1], { x: 150, y: 120 }, TILTED[3]])).toBe(false);
  });
  it("turn the page by a quarter and come back after four", () => {
    const wide = rectangle(300, 100);
    expect(pageSize(turn(wide))).toEqual({ width: 100, height: 300 });
    expect(turn(turn(turn(turn(TILTED))))).toEqual(TILTED);
    expect(area(turn(TILTED))).toBeCloseTo(area(TILTED), 8);
  });
});

describe("straightening", () => {
  it("copies a page seen from straight above exactly", () => {
    const source = draw(20, 30, (x, y) => [x * 10, y * 8, (x * y) % 256]);
    expect(warp(source, rectangle(20, 30)).data).toEqual(source.data);
  });
  it("turns clockwise together with the corners", () => {
    const source = draw(4, 2, (x, y) => [x * 50, y * 100, 0]);
    const turned = warp(source, turn(rectangle(4, 2)));
    expect([turned.width, turned.height]).toEqual([2, 4]);
    // What was at the bottom left is now at the top left.
    expect(at(turned, 0, 0)).toEqual(at(source, 0, 1));
    expect(at(turned, 1, 3)).toEqual(at(source, 3, 0));
  });
  it("puts a tilted chessboard back on its grid", () => {
    const board = (u: number, v: number) => (Math.floor(u * 6) + Math.floor(v * 8)) % 2 === 0;
    const toPage = solveHomography(TILTED, rectangle(1, 1));
    const photo = draw(540, 560, (x, y) => {
      const { x: u, y: v } = project(toPage, { x: x + 0.5, y: y + 0.5 });
      return u < 0 || v < 0 || u > 1 || v > 1 ? [90, 60, 40] : board(u, v) ? [250, 250, 250] : [10, 10, 10];
    });
    const flat = warp(photo, TILTED, { width: 240, height: 320 });
    let right = 0;
    for (let row = 0; row < 8; row += 1) for (let column = 0; column < 6; column += 1) {
      const [red] = at(flat, column * 40 + 20, row * 40 + 20) as [number];
      if (red > 128 === board((column + 0.5) / 6, (row + 0.5) / 8)) right += 1;
    }
    expect(right).toBe(48);
  });
});

/** A letter with rows of strokes, under light that falls to a third from left to right, with some grain. */
const INK = (x: number, y: number) => y % 20 >= 8 && y % 20 < 13 && x % 12 < 5 && x > 30 && x < 270 && y > 40 && y < 340;
const shaded = draw(300, 400, (x, y) => {
  const light = 235 - (x / 300) * 155;
  const value = (INK(x, y) ? 0.25 : 1) * light + (((x * 31 + y * 17) % 7) - 3);
  return [value, value, value * 0.94];
});

describe("filters", () => {
  it("mean of a box matches adding it up by hand", () => {
    const values = Uint8Array.from({ length: 35 }, (_, i) => (i * 37) % 251);
    const mean = boxMean(values, 7, 5, 2);
    for (const [x, y] of [[0, 0], [3, 2], [6, 4], [6, 0]] as const) {
      let sum = 0;
      let count = 0;
      for (let j = Math.max(0, y - 2); j <= Math.min(4, y + 2); j += 1) for (let i = Math.max(0, x - 2); i <= Math.min(6, x + 2); i += 1, count += 1) sum += values[j * 7 + i]!;
      expect(mean[y * 7 + x]).toBeCloseTo(sum / count, 3);
    }
  });
  it("crisp scan separates ink from paper right through a shadow, where one fixed threshold can't", () => {
    const mask = inkMask(shaded);
    let wrong = 0;
    for (let y = 0; y < 400; y += 1) for (let x = 0; x < 300; x += 1) if ((mask[y * 300 + x] === 1) !== INK(x, y)) wrong += 1;
    expect(wrong / mask.length).toBeLessThan(0.002);
    // Paper in the shadow is darker than ink in the light, plus a margin: no single value would do.
    expect(at(shaded, 295, 5)[0]!).toBeLessThan(90);
  });
  it("crisp scan leaves an empty page empty", () => {
    const empty = draw(200, 200, (x, y) => { const v = 180 + ((x * 13 + y * 29) % 11); return [v, v, v]; });
    expect(inkMask(empty).reduce((sum, ink) => sum + ink, 0)).toBe(0);
  });
  it("magic color whitens the paper and keeps a blue stamp blue", () => {
    const stamped = draw(300, 400, (x, y) => {
      const light = 1 - (x / 300) * 0.5;
      return x > 100 && x < 140 && y > 100 && y < 140 ? [60 * light, 70 * light, 200 * light] : [225 * light, 220 * light, 205 * light];
    });
    const out = applyFilter(stamped, "magic");
    expect(Math.min(...at(out, 20, 20), ...at(out, 280, 380))).toBeGreaterThan(235);
    const [r, , b] = at(out, 120, 120) as [number, number, number];
    expect(b - r).toBeGreaterThan(90);
  });
  it("grayscale has no color left", () => {
    const [r, g, b] = at(applyFilter(draw(2, 2, () => [200, 100, 50]), "gray"), 0, 0) as [number, number, number];
    expect([g, b]).toEqual([r, r]);
    expect(r).toBe(124);
  });
  it("packs eight pixels into a byte, white as 1, with full rows", () => {
    expect([...packBits(Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 9, 2)]).toEqual([0x7f, 0x7f, 0xff, 0xff]);
  });
  it("fits a size to its longer side", () => expect(fitSize({ width: 300, height: 400 }, 200)).toEqual({ width: 150, height: 200 }));
});

describe("finding the page", () => {
  const quad = scale([{ x: 0.2, y: 0.12 }, { x: 0.82, y: 0.18 }, { x: 0.88, y: 0.9 }, { x: 0.12, y: 0.84 }], 200, 260);
  it("finds a tilted sheet with writing on a table", () => {
    const toPage = solveHomography(quad, rectangle(1, 1));
    const found = findPageShares(draw(200, 260, (x, y) => {
      const { x: u, y: v } = project(toPage, { x: x + 0.5, y: y + 0.5 });
      if (u < 0 || v < 0 || u > 1 || v > 1) return [70 + (x % 9), 50, 40];
      return v > 0.2 && v < 0.8 && u > 0.1 && u < 0.9 && Math.floor(v * 60) % 4 === 0 ? [60, 60, 60] : [225, 222, 214];
    }));
    expect(found).not.toBeNull();
    scale(found!, 200, 260).forEach((corner, i) => expect(Math.hypot(corner.x - quad[i]!.x, corner.y - quad[i]!.y)).toBeLessThan(5));
  });
  it("says nothing when there is no sheet", () => {
    expect(findPageShares(draw(100, 100, () => [200, 200, 200]))).toBeNull();
    expect(findPageShares(draw(120, 120, (x, y) => ((x >> 3) + (y >> 3)) % 2 ? [230, 230, 230] : [40, 40, 40]))).toBeNull();
  });
  it("has a usable frame to start from", () => expect(isPage(inset(100, 200, 0.06))).toBe(true));
});
