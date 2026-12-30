"use client";

import { fitSize, type Pixels } from "@/lib/scan/pixels";
import { isJpeg, isPng, jpegTurns } from "./metadata";

export function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("The device ran out of memory. Try fewer or smaller pages.");
  return { canvas, context };
}

/** Safari keeps the memory of a canvas until its size changes, and stops giving out new ones at some point. */
export function release(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

export function toBlob(canvas: HTMLCanvasElement, type: "image/jpeg" | "image/png", quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The device ran out of memory. Try fewer or smaller pages."))), type, quality));
}

/** Decodes a picture the way it is meant to be seen, with the orientation from its EXIF data applied. */
export async function decode(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob);
  } catch {
    throw new Error("This picture can't be read. The file may be damaged.");
  }
}

/** The pixels of a picture, scaled down to at most `longSide`. */
export async function readPixels(blob: Blob, longSide: number): Promise<Pixels> {
  const bitmap = await decode(blob);
  const size = Math.max(bitmap.width, bitmap.height) > longSide ? fitSize(bitmap, longSide) : { width: bitmap.width, height: bitmap.height };
  const { canvas, context } = makeCanvas(size.width, size.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const { data } = context.getImageData(0, 0, size.width, size.height);
  release(canvas);
  return { data: data as Uint8ClampedArray<ArrayBuffer>, ...size };
}

export async function encodePixels(source: Pixels, type: "image/jpeg" | "image/png", quality?: number): Promise<Blob> {
  const { canvas, context } = makeCanvas(source.width, source.height);
  context.putImageData(new ImageData(source.data, source.width, source.height), 0, 0);
  const blob = await toBlob(canvas, type, quality);
  release(canvas);
  return blob;
}

/**
 * A picture file in a form that fits into a PDF. JPG and PNG go in as they are, without a loss. WebP, and the rare photo that is stored
 * mirrored, are drawn again on white.
 */
export async function forPdf(file: Blob): Promise<{ bytes: Uint8Array<ArrayBuffer>; turns: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isPng(bytes)) return { bytes, turns: 0 };
  const turns = isJpeg(bytes) ? jpegTurns(bytes) : null;
  if (turns !== null) return { bytes, turns };
  const bitmap = await decode(file);
  const { canvas, context } = makeCanvas(bitmap.width, bitmap.height);
  context.fillStyle = "#fff";
  context.fillRect(0, 0, bitmap.width, bitmap.height);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await toBlob(canvas, "image/jpeg", 0.93);
  release(canvas);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), turns: 0 };
}
