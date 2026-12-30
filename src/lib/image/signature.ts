import { luminance, paperLight, type Pixels } from "@/lib/scan/pixels";

/** The smallest box around everything that is not see-through, or null when there is nothing. */
export function inkBox({ data, width, height }: Pixels): { x: number; y: number; width: number; height: number } | null {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3]! < 24) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

export function hasTransparency({ data }: Pixels): boolean {
  let clear = 0;
  for (let at = 3; at < data.length; at += 4) if (data[at]! < 200) clear += 1;
  return clear > data.length / 4 / 50;
}

/** Lifts a signature off a photo of paper: the paper becomes see-through, shadows included, and the ink keeps its color. */
export function liftInk(source: Pixels): Pixels {
  const { data, width, height } = source;
  const gray = luminance(source);
  const paper = paperLight(gray, width, height);
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0, at = 0; i < gray.length; i += 1, at += 4) {
    const share = gray[i]! / paper[i]!;
    const alpha = Math.min(1, Math.max(0, (0.82 - share) / 0.3));
    if (alpha === 0) continue;
    // Faint edges are a mix of ink and paper. Taking the paper out again keeps them from looking pale on a white page.
    for (let c = 0; c < 3; c += 1) out[at + c] = (data[at + c]! - paper[i]! * (1 - alpha)) / alpha;
    out[at + 3] = alpha * 255;
  }
  return { data: out, width, height };
}
