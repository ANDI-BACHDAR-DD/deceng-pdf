import { crc32 } from "./crc32";

type Bytes = Uint8Array<ArrayBuffer>;

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export function isPng(bytes: Uint8Array): boolean {
  return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}

interface Segment {
  marker: number;
  start: number;
  end: number;
}

/** The segments of a JPEG up to the picture data, and where that begins. */
function segments(bytes: Uint8Array): { list: Segment[]; scan: number } {
  const list: Segment[] = [];
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xda) return { list, scan: at };
    const end = at + 2 + ((bytes[at + 2]! << 8) | bytes[at + 3]!);
    if (end > bytes.length) break;
    list.push({ marker, start: at, end });
    at = end;
  }
  throw new Error("This JPEG is damaged.");
}

/** Quarter turns clockwise that show a photo upright, from its EXIF orientation. Null means that it is also mirrored. */
export function jpegTurns(bytes: Uint8Array): 0 | 1 | 2 | 3 | null {
  let list: Segment[];
  try {
    list = segments(bytes).list;
  } catch {
    return 0;
  }
  for (const { marker, start, end } of list) {
    if (marker !== 0xe1 || String.fromCharCode(...bytes.subarray(start + 4, start + 8)) !== "Exif") continue;
    const view = new DataView(bytes.buffer, bytes.byteOffset + start + 10, end - start - 10);
    if (view.byteLength < 8) return 0;
    const little = view.getUint16(0) === 0x4949;
    const directory = view.getUint32(4, little);
    if (directory + 2 > view.byteLength) return 0;
    const count = view.getUint16(directory, little);
    for (let i = 0; i < count; i += 1) {
      const entry = directory + 2 + i * 12;
      if (entry + 12 > view.byteLength) return 0;
      if (view.getUint16(entry, little) !== 0x0112) continue;
      const turns: Record<number, 0 | 1 | 2 | 3> = { 1: 0, 6: 1, 3: 2, 8: 3 };
      const value = view.getUint16(entry + 8, little);
      return value in turns ? turns[value]! : value >= 2 && value <= 7 ? null : 0;
    }
  }
  return 0;
}

/**
 * A copy of the JPEG without what the camera wrote beside the picture: place, time, device, thumbnail. The picture data is not touched.
 * Three things stay, because they decide how the picture looks: JFIF, the color profile, and Adobe's note on color.
 */
export function stripJpeg(bytes: Uint8Array): Bytes {
  const { list, scan } = segments(bytes);
  const keep = list.filter(({ marker, start }) => {
    if (marker === 0xfe) return false;
    if (marker < 0xe0 || marker > 0xef) return true;
    if (marker === 0xe2) return String.fromCharCode(...bytes.subarray(start + 4, start + 15)) === "ICC_PROFILE";
    return marker === 0xe0 || marker === 0xee;
  });
  const size = 2 + keep.reduce((sum, { start, end }) => sum + end - start, 0) + bytes.length - scan;
  const out = new Uint8Array(size);
  out.set([0xff, 0xd8]);
  let at = 2;
  for (const { start, end } of keep) {
    out.set(bytes.subarray(start, end), at);
    at += end - start;
  }
  out.set(bytes.subarray(scan), at);
  return out;
}

/** Writes the resolution into a JPEG or PNG, so that other programs show it at the size of the paper. Browsers leave it out. */
export function withDpi(bytes: Bytes, dpi: number): Bytes {
  if (isJpeg(bytes)) {
    const value = Math.round(dpi);
    const density = [1, value >> 8, value & 255, value >> 8, value & 255];
    if (String.fromCharCode(...bytes.subarray(6, 10)) === "JFIF") {
      const out = bytes.slice();
      out.set(density, 13);
      return out;
    }
    const out = new Uint8Array(bytes.length + 18);
    out.set([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, ...density, 0, 0]);
    out.set(bytes.subarray(2), 20);
    return out;
  }
  if (!isPng(bytes)) return bytes;
  // IHDR is always first and always 25 bytes long. The pHYs chunk goes right behind it.
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  const perMeter = Math.round(dpi / 0.0254);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4);
  view.setUint32(8, perMeter);
  view.setUint32(12, perMeter);
  chunk[16] = 1;
  view.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.subarray(0, 33));
  out.set(chunk, 33);
  out.set(bytes.subarray(33), 33 + chunk.length);
  return out;
}

/** What the camera wrote into a JPEG about itself and the place. Null when there is nothing. */
export function photoNotes(bytes: Uint8Array): { gps: boolean; camera: string } | null {
  let list: Segment[];
  try {
    list = segments(bytes).list;
  } catch {
    return null;
  }
  let found: { gps: boolean; camera: string } | null = null;
  for (const { marker, start, end } of list) {
    if (marker === 0xfe || marker === 0xed) found ??= { gps: false, camera: "" };
    if (marker !== 0xe1) continue;
    found ??= { gps: false, camera: "" };
    if (String.fromCharCode(...bytes.subarray(start + 4, start + 8)) !== "Exif") continue;
    const view = new DataView(bytes.buffer, bytes.byteOffset + start + 10, end - start - 10);
    if (view.byteLength < 8) continue;
    const little = view.getUint16(0) === 0x4949;
    const directory = view.getUint32(4, little);
    if (directory + 2 > view.byteLength) continue;
    const names: string[] = [];
    for (let i = 0; i < view.getUint16(directory, little); i += 1) {
      const entry = directory + 2 + i * 12;
      if (entry + 12 > view.byteLength) break;
      const tag = view.getUint16(entry, little);
      if (tag === 0x8825) found.gps = true;
      if (tag !== 0x010f && tag !== 0x0110) continue;
      const length = view.getUint32(entry + 4, little);
      const at = length <= 4 ? entry + 8 : view.getUint32(entry + 8, little);
      if (at + length > view.byteLength) continue;
      names.push(new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset + at, length)).replace(/\0.*$/s, "").trim());
    }
    // Many models repeat the name of their maker.
    const [maker = "", model = ""] = names;
    found.camera = model.startsWith(maker) ? model : `${maker} ${model}`.trim();
  }
  return found;
}
