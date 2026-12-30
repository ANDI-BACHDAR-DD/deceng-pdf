"use client";

import type { SheetJob, SheetReply } from "@/workers/sheet.worker";
import type { NumberStyle, SheetHead } from "./table";
import type { Fonts, SheetOptions } from "./to-pdf";

let fonts: Promise<Fonts> | null = null;
function loadFonts(): Promise<Fonts> {
  const get = async (name: string) => {
    const response = await fetch(`/fonts/${name}.ttf`);
    if (!response.ok) throw new Error("This page is out of date. Load it again.");
    return new Uint8Array(await response.arrayBuffer());
  };
  fonts ??= Promise.all([get("inter-regular"), get("inter-bold")]).then(([regular, bold]) => ({ regular, bold }));
  fonts.catch(() => {
    fonts = null;
  });
  return fonts;
}

/** One open file, with a worker of its own that keeps its tables. */
export class SheetSession {
  private worker = new Worker(new URL("../../workers/sheet.worker.ts", import.meta.url), { type: "module" });
  private next = 0;
  private waiting = new Map<number, { resolve: (value: never) => void; reject: (reason: Error) => void }>();

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<SheetReply>) => {
      const job = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if (data.ok) job?.resolve(data.result as never);
      else job?.reject(new Error(data.message));
    };
    this.worker.onerror = () => {
      for (const job of this.waiting.values()) job.reject(new Error("This table is too large for this device."));
      this.waiting.clear();
    };
  }

  private send<T>(job: SheetJob, transfer: Transferable[] = []): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = (this.next += 1);
      this.waiting.set(id, { resolve: resolve as (value: never) => void, reject });
      this.worker.postMessage({ id, job }, transfer);
    });
  }

  async read(file: File, numbers: NumberStyle): Promise<SheetHead[]> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Old files that call themselves .xls are often CSV or web pages in disguise. SheetJS tells them apart, except for real CSV.
    const csv = /\.csv$/i.test(file.name) && !(bytes[0] === 0x50 && bytes[1] === 0x4b);
    return this.send<SheetHead[]>({ type: "read", name: file.name.replace(/\.[^.]+$/, ""), bytes, csv, numbers }, [bytes.buffer]);
  }

  /** With `rows`, only that many rows of every sheet, for a quick look. */
  async build(sheets: { index: number; header: number }[], options: SheetOptions, rows: number | null): Promise<Uint8Array<ArrayBuffer>> {
    return this.send({ type: "build", sheets, options, fonts: await loadFonts(), rows });
  }

  close(): void {
    this.worker.terminate();
    this.waiting.clear();
  }
}
