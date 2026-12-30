import { browserRecode } from "@/lib/compress/browser-recode";
import { compressPdf, inspectPdf, type Aim, type CompressResult, type PdfFacts } from "@/lib/compress/compress";
import type { Bytes } from "@/lib/compress/images";
import { picturePdf, type PicturePage } from "@/lib/compress/picture-pdf";
import { paperFor, type PageResize } from "@/lib/compress/resize";

export type CompressJob =
  | { type: "inspect"; bytes: Bytes }
  | { type: "compress"; bytes: Bytes; aim: Aim; resize: PageResize }
  | { type: "pictures"; pages: PicturePage[]; resize: PageResize };
export type CompressReply = { step: [number, number] } | { result: PdfFacts | CompressResult | Bytes } | { error: string };

declare const self: { onmessage: ((event: MessageEvent<CompressJob>) => void) | null; postMessage: (message: CompressReply, transfer?: Transferable[]) => void };

self.onmessage = async ({ data: job }) => {
  try {
    if (job.type === "inspect") return self.postMessage({ result: await inspectPdf(job.bytes) });
    if (job.type === "compress") {
      const result = await compressPdf(job.bytes, job.aim, job.resize, browserRecode, (done, total) => self.postMessage({ step: [done, total] }));
      return self.postMessage({ result }, [result.bytes.buffer]);
    }
    const bytes = await picturePdf(job.pages, paperFor(job.resize));
    self.postMessage({ result: bytes }, [bytes.buffer]);
  } catch (problem) {
    self.postMessage({ error: problem instanceof Error ? problem.message : "Something went wrong." });
  }
};
