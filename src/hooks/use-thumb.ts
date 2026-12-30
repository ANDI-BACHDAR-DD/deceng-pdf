"use client";

import { useEffect, useState } from "react";
import { decode, makeCanvas, release, toBlob } from "@/lib/image/canvas";
import { fitSize } from "@/lib/scan/pixels";

export interface Thumb {
  url: string;
  /** Size of the original, upright. */
  width: number;
  height: number;
}

const made = new WeakMap<Blob, Promise<Thumb>>();
let queue: Promise<unknown> = Promise.resolve();

async function make(file: Blob): Promise<Thumb> {
  const bitmap = await decode(file);
  const { width, height } = bitmap;
  const size = Math.max(width, height) > 640 ? fitSize(bitmap, 640) : { width, height };
  const { canvas, context } = makeCanvas(size.width, size.height);
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const blob = await toBlob(canvas, "image/jpeg", 0.85);
  release(canvas);
  return { url: URL.createObjectURL(blob), width, height };
}

/** A small copy of a photo. One is made at a time: fifty decoded phone photos at once would fill the memory of a phone. */
export function useThumb(file: Blob): Thumb | "broken" | null {
  const [thumb, setThumb] = useState<Thumb | "broken" | null>(null);
  useEffect(() => {
    let current = true;
    let job = made.get(file);
    if (!job) {
      job = queue.then(() => make(file));
      queue = job.catch(() => undefined);
      made.set(file, job);
    }
    job.then(
      (result) => current && setThumb(result),
      () => current && setThumb("broken"),
    );
    return () => {
      current = false;
    };
  }, [file]);
  return thumb;
}
