"use client";

import type { PdfJob, Reply, ScanJob, ScanResult } from "@/workers/studio.worker";

interface Pending {
  resolve: (value: never) => void;
  reject: (reason: Error) => void;
  onProgress?: (done: number) => void;
}

let worker: Worker | null = null;
let next = 0;
const pending = new Map<number, Pending>();

function connect(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("../workers/studio.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    const job = pending.get(data.id);
    if (!job) return;
    if ("progress" in data) return job.onProgress?.(data.progress);
    pending.delete(data.id);
    if (data.ok) job.resolve(data.result as never);
    else job.reject(new Error(data.message));
  };
  // A worker that ran out of memory says nothing more. Start over with a new one, and tell everybody who waits.
  worker.onerror = () => {
    worker?.terminate();
    worker = null;
    for (const job of pending.values()) job.reject(new Error("The device ran out of memory. Try fewer or smaller pages."));
    pending.clear();
  };
  return worker;
}

/** Heavy work runs beside the page, one job after another, so that the page stays smooth. Buffers are handed over, not copied. */
export function runScan(job: Omit<ScanJob, "type">): Promise<ScanResult> {
  return new Promise((resolve, reject) => {
    const id = (next += 1);
    pending.set(id, { resolve: resolve as Pending["resolve"], reject });
    connect().postMessage({ id, job: { type: "scan", ...job } }, [job.source.data.buffer]);
  });
}

export function buildPdf(images: PdfJob["images"], options: PdfJob["options"], onProgress?: (done: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const id = (next += 1);
    pending.set(id, { resolve: resolve as Pending["resolve"], reject, onProgress });
    connect().postMessage({ id, job: { type: "pdf", images, options } }, [...new Set(images.map((image) => image.bytes.buffer))]);
  });
}
