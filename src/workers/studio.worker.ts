import type { Quad } from "@/lib/scan/geometry";
import { scale, sheetSize } from "@/lib/scan/geometry";
import { applyFilter, fitSize, inkMask, packBits, warp, type Pixels, type ScanFilter } from "@/lib/scan/pixels";
import { snapToPaper, type PaperSize } from "@/lib/pdf/layout";
import { imagesToPdf, type BuildOptions, type PageImage } from "@/lib/pdf/images-to-pdf";

/** Corners are shares of the width and height of the photo. */
export interface ScanJob {
  type: "scan";
  source: Pixels;
  corners: Quad;
  filter: ScanFilter;
  longSide: number;
  paper: PaperSize;
  /** Black and white as single bits, for the PDF, in place of colors for the screen. */
  bits: boolean;
}

export interface PdfJob {
  type: "pdf";
  images: PageImage[];
  options: Omit<BuildOptions, "onPage">;
}

export type ScanResult = { kind: "pixels"; pixels: Pixels } | { kind: "bits"; bytes: Uint8Array<ArrayBuffer>; width: number; height: number };
export type Job = ScanJob | PdfJob;
export type Reply = { id: number; ok: true; result: ScanResult | Uint8Array<ArrayBuffer> } | { id: number; ok: false; message: string } | { id: number; progress: number };

declare const self: { onmessage: ((event: MessageEvent<{ id: number; job: Job }>) => void) | null; postMessage: (message: Reply, transfer: Transferable[]) => void };

function scan(job: ScanJob): ScanResult {
  const quad = scale(job.corners, job.source.width, job.source.height);
  const size = fitSize(snapToPaper(sheetSize(quad, job.source), job.paper), job.longSide);
  const straight = warp(job.source, quad, size);
  if (job.filter === "crisp" && job.bits) return { kind: "bits", bytes: packBits(inkMask(straight), size.width, size.height), ...size };
  return { kind: "pixels", pixels: applyFilter(straight, job.filter) };
}

self.onmessage = async ({ data: { id, job } }: MessageEvent<{ id: number; job: Job }>) => {
  const reply = (message: Reply, transfer: Transferable[] = []) => self.postMessage(message, transfer);
  try {
    if (job.type === "scan") {
      const result = scan(job);
      reply({ id, ok: true, result }, [result.kind === "bits" ? result.bytes.buffer : result.pixels.data.buffer]);
    } else {
      const result = await imagesToPdf(job.images, { ...job.options, onPage: (done) => reply({ id, progress: done }) });
      reply({ id, ok: true, result }, [result.buffer]);
    }
  } catch (problem) {
    reply({ id, ok: false, message: problem instanceof Error ? problem.message : "Something went wrong." });
  }
};
