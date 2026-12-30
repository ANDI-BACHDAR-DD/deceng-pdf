import { pageSize, rectangle, solveHomography, type Quad } from "./geometry";

/** The shape of ImageData, without needing a browser to make one. */
export interface Pixels {
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

export type ScanFilter = "crisp" | "magic" | "gray" | "original";

export function pixels(width: number, height: number): Pixels {
  return { data: new Uint8ClampedArray(width * height * 4), width, height };
}

/** Width and height in whole pixels with the longer side at `longSide`. */
export function fitSize(size: { width: number; height: number }, longSide: number): { width: number; height: number } {
  const factor = longSide / Math.max(size.width, size.height);
  return { width: Math.max(1, Math.round(size.width * factor)), height: Math.max(1, Math.round(size.height * factor)) };
}

/** Straightens the page inside `quad`. For every pixel of the result it looks up where that spot is in the photo, and blends the four pixels around it. */
export function warp(source: Pixels, quad: Quad, size: { width: number; height: number } = fitSize(pageSize(quad), Math.max(...Object.values(pageSize(quad))))): Pixels {
  const { width, height } = size;
  const out = pixels(width, height);
  const h = solveHomography(rectangle(width, height), quad);
  const { data, width: sw, height: sh } = source;
  const target = out.data;
  let at = 0;
  for (let y = 0; y < height; y += 1) {
    const cy = y + 0.5;
    for (let x = 0; x < width; x += 1) {
      const cx = x + 0.5;
      const w = h[6] * cx + h[7] * cy + 1;
      const sx = Math.min(sw - 1, Math.max(0, (h[0] * cx + h[1] * cy + h[2]) / w - 0.5));
      const sy = Math.min(sh - 1, Math.max(0, (h[3] * cx + h[4] * cy + h[5]) / w - 0.5));
      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const a = (y0 * sw + x0) * 4;
      const b = x0 + 1 < sw ? a + 4 : a;
      const down = y0 + 1 < sh ? sw * 4 : 0;
      for (let c = 0; c < 3; c += 1) {
        const top = data[a + c]! + (data[b + c]! - data[a + c]!) * fx;
        const bottom = data[a + down + c]! + (data[b + down + c]! - data[a + down + c]!) * fx;
        target[at + c] = top + (bottom - top) * fy;
      }
      target[at + 3] = 255;
      at += 4;
    }
  }
  return out;
}

export function luminance({ data, width, height }: Pixels): Uint8Array {
  const gray = new Uint8Array(width * height);
  for (let i = 0, at = 0; i < gray.length; i += 1, at += 4) gray[i] = (data[at]! * 299 + data[at + 1]! * 587 + data[at + 2]! * 114 + 500) / 1000;
  return gray;
}

/** The mean around every pixel, in time that does not depend on the radius: running sums along rows, then along columns. */
export function boxMean(values: Uint8Array | Float32Array, width: number, height: number, radius: number): Float32Array {
  const rows = new Float32Array(values.length);
  for (let y = 0; y < height; y += 1) {
    const line = y * width;
    let sum = 0;
    for (let x = 0; x < Math.min(radius, width); x += 1) sum += values[line + x]!;
    for (let x = 0; x < width; x += 1) {
      if (x + radius < width) sum += values[line + x + radius]!;
      if (x - radius - 1 >= 0) sum -= values[line + x - radius - 1]!;
      rows[line + x] = sum / (Math.min(width - 1, x + radius) - Math.max(0, x - radius) + 1);
    }
  }
  const out = new Float32Array(values.length);
  const sums = new Float64Array(width);
  for (let y = 0; y < Math.min(radius, height); y += 1) for (let x = 0; x < width; x += 1) sums[x]! += rows[y * width + x]!;
  for (let y = 0; y < height; y += 1) {
    const add = y + radius < height ? (y + radius) * width : -1;
    const drop = y - radius - 1 >= 0 ? (y - radius - 1) * width : -1;
    const count = Math.min(height - 1, y + radius) - Math.max(0, y - radius) + 1;
    for (let x = 0; x < width; x += 1) {
      if (add >= 0) sums[x]! += rows[add + x]!;
      if (drop >= 0) sums[x]! -= rows[drop + x]!;
      out[y * width + x] = sums[x]! / count;
    }
  }
  return out;
}

/**
 * How bright bare paper would be at every pixel. The brightest value of each small tile is paper wherever there is any, so writing does
 * not pull the estimate down as it would with a plain mean. Smoothed and stretched back, it follows shadows but not letters.
 */
export function paperLight(gray: Uint8Array, width: number, height: number): Float32Array {
  const tile = Math.max(4, Math.round(Math.max(width, height) / 90));
  const tw = Math.ceil(width / tile);
  const th = Math.ceil(height / tile);
  const bright = new Float32Array(tw * th);
  const counts = new Uint32Array(256);
  for (let ty = 0; ty < th; ty += 1) {
    for (let tx = 0; tx < tw; tx += 1) {
      counts.fill(0);
      let total = 0;
      for (let y = ty * tile; y < Math.min(height, (ty + 1) * tile); y += 1) for (let x = tx * tile; x < Math.min(width, (tx + 1) * tile); x += 1, total += 1) counts[gray[y * width + x]!]! += 1;
      // The 90th percentile: the very brightest pixels are noise and glare.
      let left = total * 0.1;
      let level = 255;
      while (level > 0 && (left -= counts[level]!) > 0) level -= 1;
      bright[ty * tw + tx] = level;
    }
  }
  // A tile that is all ink borrows from its neighbors.
  const spread = new Float32Array(bright.length);
  for (let y = 0; y < th; y += 1) for (let x = 0; x < tw; x += 1) {
    let best = 0;
    for (let j = Math.max(0, y - 2); j <= Math.min(th - 1, y + 2); j += 1) for (let i = Math.max(0, x - 2); i <= Math.min(tw - 1, x + 2); i += 1) best = Math.max(best, bright[j * tw + i]!);
    spread[y * tw + x] = best;
  }
  const smooth = boxMean(spread, tw, th, 2);
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const gy = Math.min(th - 1, Math.max(0, (y + 0.5) / tile - 0.5));
    const y0 = gy | 0;
    const y1 = Math.min(th - 1, y0 + 1);
    const fy = gy - y0;
    for (let x = 0; x < width; x += 1) {
      const gx = Math.min(tw - 1, Math.max(0, (x + 0.5) / tile - 0.5));
      const x0 = gx | 0;
      const x1 = Math.min(tw - 1, x0 + 1);
      const fx = gx - x0;
      const top = smooth[y0 * tw + x0]! * (1 - fx) + smooth[y0 * tw + x1]! * fx;
      const bottom = smooth[y1 * tw + x0]! * (1 - fx) + smooth[y1 * tw + x1]! * fx;
      out[y * width + x] = Math.max(1, top * (1 - fy) + bottom * fy);
    }
  }
  return out;
}

/**
 * Ink or paper for every pixel, judged against its surroundings, so a shadow over half the page does not matter (after Bradley and Roth, 2007).
 * A pixel is ink when it is clearly darker than the mean around it, and also darker than the paper there: without the second
 * test, the grain of empty paper turns into specks.
 * It is made for writing. A picture, such as the portrait on an ID card, looks to it like paper in a shadow and loses its shades.
 */
export function inkMask(source: Pixels): Uint8Array {
  const { width, height } = source;
  const gray = luminance(source);
  const mean = boxMean(gray, width, height, Math.max(6, Math.round(Math.max(width, height) / 60)));
  const paper = paperLight(gray, width, height);
  const mask = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i += 1) {
    const value = gray[i]!;
    const share = value / paper[i]!;
    // Large black areas have a dark mean of their own, so anything far darker than paper is ink in any case.
    if (share < 0.42 || (share < 0.84 && value < mean[i]! * 0.88)) mask[i] = 1;
  }
  return mask;
}

function paint(mask: Uint8Array, width: number, height: number): Pixels {
  const out = pixels(width, height);
  const words = new Uint32Array(out.data.buffer);
  for (let i = 0; i < mask.length; i += 1) words[i] = mask[i] ? 0xff000000 : 0xffffffff;
  return out;
}

/** Whitens the paper and keeps the ink: every color is divided by the light that falls on it, then contrast and saturation get a push. */
function magic(source: Pixels): Pixels {
  const { data, width, height } = source;
  const light = luminance(source);
  const paper = paperLight(light, width, height);
  // The tint of the paper under the lamp, from the pixels that are paper. Taking it out turns cream and lamp yellow into white.
  const tint = [0, 0, 0, 0];
  for (let i = 0, at = 0; i < paper.length; i += 1, at += 4) {
    if (light[i]! < paper[i]! * 0.88) continue;
    tint[0]! += data[at]!;
    tint[1]! += data[at + 1]!;
    tint[2]! += data[at + 2]!;
    tint[3]! += light[i]!;
  }
  // At most a third either way: a page that is one colored surface is not white paper.
  const [red, green, blue] = [0, 1, 2].map((c) => (tint[c]! > 0 ? Math.min(1.33, Math.max(0.75, tint[3]! / tint[c]!)) : 1)) as [number, number, number];
  const out = pixels(width, height);
  for (let i = 0, at = 0; i < paper.length; i += 1, at += 4) {
    const gain = 255 / paper[i]!;
    const r = data[at]! * gain * red;
    const g = data[at + 1]! * gain * green;
    const b = data[at + 2]! * gain * blue;
    const gray = r * 0.299 + g * 0.587 + b * 0.114;
    // Near paper white, everything goes to white. Darker tones keep their place, slightly deepened.
    const level = Math.min(1, gray / 238);
    const curve = level * level * (1.6 - 0.6 * level);
    const lift = gray > 0 ? (curve * 255) / gray : 0;
    const base = curve * 255;
    out.data[at] = base + (r * lift - base) * 1.35;
    out.data[at + 1] = base + (g * lift - base) * 1.35;
    out.data[at + 2] = base + (b * lift - base) * 1.35;
    out.data[at + 3] = 255;
  }
  return out;
}

export function applyFilter(source: Pixels, filter: ScanFilter): Pixels {
  const { width, height } = source;
  if (filter === "original") return source;
  if (filter === "crisp") return paint(inkMask(source), width, height);
  if (filter === "magic") return magic(source);
  const gray = luminance(source);
  const out = pixels(width, height);
  const words = new Uint32Array(out.data.buffer);
  for (let i = 0; i < gray.length; i += 1) words[i] = 0xff000000 | (gray[i]! * 0x010101);
  return out;
}

/** Eight pixels to a byte, rows filled up to whole bytes, 1 for white: the way PDF stores a black and white image. */
export function packBits(mask: Uint8Array, width: number, height: number): Uint8Array<ArrayBuffer> {
  const stride = Math.ceil(width / 8);
  const out = new Uint8Array(stride * height).fill(0xff);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (mask[y * width + x]) out[y * stride + (x >> 3)]! &= ~(0x80 >> (x & 7));
  return out;
}
