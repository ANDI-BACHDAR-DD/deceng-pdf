"use client";

import type { EditJobs, EditKind, EditMessage, EditReply } from "@/workers/edit.worker";

export class EditError extends Error {
  constructor(message: string, readonly reason?: string) {
    super(message);
    this.name = "EditError";
  }
}

/** One worker per job. When it ends, everything it held goes with it: pages, and passwords too. */
export function edit<K extends EditKind>(kind: K, input: EditJobs[K]["in"], onDone?: (done: number) => void): Promise<EditJobs[K]["out"]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../../workers/edit.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<EditReply>) => {
      if ("done" in data) return onDone?.(data.done);
      worker.terminate();
      if ("error" in data) reject(new EditError(data.error, data.reason));
      else resolve(data.result as EditJobs[K]["out"]);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new EditError("The device ran out of memory. Close other tabs, or work with fewer pages."));
    };
    worker.postMessage({ kind, ...input } as EditMessage);
  });
}

export const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
export const asPdf = (bytes: Uint8Array<ArrayBuffer>) => new Blob([bytes], { type: "application/pdf" });
