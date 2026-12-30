import { stripJpeg } from "@/lib/image/metadata";
import type { Bytes, Recode } from "./images";

/** Works on a page and in a worker, on whichever canvas there is. */
export const browserRecode: Recode = async (picture, { width, height }, quality) => {
  let source: ImageBitmap;
  if (picture.kind === "jpeg") {
    // Without its notes: readers of PDFs ignore the orientation in a photo, and a browser would apply it.
    source = await createImageBitmap(new Blob([stripJpeg(picture.bytes)], { type: "image/jpeg" }));
  } else {
    const pixels = new ImageData(picture.width, picture.height);
    const words = new Uint32Array(pixels.data.buffer);
    for (let i = 0, at = 0; i < words.length; i += 1, at += 3) words[i] = 0xff000000 | (picture.bytes[at + 2]! << 16) | (picture.bytes[at + 1]! << 8) | picture.bytes[at]!;
    source = await createImageBitmap(pixels);
  }
  try {
    if (typeof OffscreenCanvas !== "undefined") {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No canvas.");
      context.imageSmoothingQuality = "high";
      context.drawImage(source, 0, 0, width, height);
      return new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality })).arrayBuffer()) as Bytes;
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas.");
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    canvas.width = 0;
    if (!blob) throw new Error("No canvas.");
    return new Uint8Array(await blob.arrayBuffer()) as Bytes;
  } finally {
    source.close();
  }
};
