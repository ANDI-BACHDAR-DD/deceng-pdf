"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import type { CompressJob, CompressReply } from "@/workers/compress.worker";
import { release, toBlob } from "@/lib/image/canvas";
import { drawPage, scaleFor } from "@/lib/pdf/document";
import { browserRecode } from "./browser-recode";
import { chooseLevel, compressPdf, LADDER, samplePages, type Aim, type CompressResult, type Level, type PdfFacts } from "./compress";
import type { Bytes } from "./images";
import type { PicturePage } from "./picture-pdf";
import { paperFor, type PageResize } from "./resize";

export interface Plan {
  aim: Aim;
  resize: PageResize;
  /** Whether pages may turn into pictures: never, when nothing else reaches the size, or in any case. */
  pictures: "never" | "if-needed" | "always";
}

export interface Outcome {
  blob: Blob;
  /** What was done: nothing, packing only, pictures inside the pages, or whole pages. */
  method: "unchanged" | "packed" | "images" | "pages";
  level: Level | null;
  pictures: number;
  /** False when a file size was asked for and could not be reached. */
  reached: boolean;
}

export interface Step {
  label: string;
  done: number;
  total: number;
}

const stopped = () => new DOMException("Stopped", "AbortError");

/** One worker per job, so that a job nobody waits for any more can be ended at once. */
function ask<T>(job: CompressJob, transfer: Transferable[], signal: AbortSignal, onStep?: (done: number, total: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(stopped());
    const worker = new Worker(new URL("../../workers/compress.worker.ts", import.meta.url), { type: "module" });
    const end = () => {
      worker.terminate();
      signal.removeEventListener("abort", stop);
    };
    const stop = () => {
      end();
      reject(stopped());
    };
    signal.addEventListener("abort", stop);
    worker.onmessage = ({ data }: MessageEvent<CompressReply>) => {
      if ("step" in data) return onStep?.(...data.step);
      end();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data.result as T);
    };
    worker.onerror = () => {
      end();
      reject(new Error("The device ran out of memory. Close other tabs, or split the PDF first."));
    };
    worker.postMessage(job, transfer);
  });
}

export async function inspect(file: Blob, signal: AbortSignal): Promise<PdfFacts> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return ask<PdfFacts>({ type: "inspect", bytes }, [bytes.buffer], signal);
}

const PAGE_OVERHEAD = 420;

async function pageAsJpeg(pdf: PDFDocumentProxy, number: number, level: Level, resize: PageResize): Promise<PicturePage> {
  const page = await pdf.getPage(number);
  const { width, height } = page.getViewport({ scale: 1 });
  const paper = paperFor(resize);
  const factor = paper ? Math.min(paper.width / width, paper.height / height) : 1;
  const { scale } = scaleFor({ width, height }, level.dpi * factor);
  const canvas = await drawPage(page, scale, true);
  const blob = await toBlob(canvas, "image/jpeg", level.quality);
  release(canvas);
  page.cleanup();
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width, height };
}

export async function asPictures(pdf: PDFDocumentProxy, plan: Plan, signal: AbortSignal, onStep: (step: Step) => void): Promise<{ bytes: Bytes; level: Level }> {
  const total = pdf.numPages;
  const check = () => {
    if (signal.aborted) throw stopped();
  };
  let at = 0;
  const { aim } = plan;
  if (aim.kind === "size") {
    // A few pages tell which step will fit. They are drawn again and again, the whole document hopefully once.
    onStep({ label: "Finding the best quality", done: 0, total: 0 });
    const samples = samplePages(total, 4);
    const estimates: number[] = [];
    for (const level of LADDER) {
      let sum = 0;
      for (const number of samples) {
        sum += (await pageAsJpeg(pdf, number, level, plan.resize)).jpeg.length + PAGE_OVERHEAD;
        check();
      }
      estimates.push((sum / samples.length) * total);
      if (estimates.at(-1)! <= aim.bytes * 0.97) break;
    }
    at = chooseLevel(estimates, aim.bytes * 0.97);
  }
  for (;;) {
    const level = aim.kind === "level" ? aim.level : LADDER[at]!;
    const pages: PicturePage[] = [];
    let size = 0;
    for (let number = 1; number <= total; number += 1) {
      onStep({ label: `Page ${number} of ${total}`, done: number - 1, total });
      const page = await pageAsJpeg(pdf, number, level, plan.resize);
      check();
      size += page.jpeg.length + PAGE_OVERHEAD;
      pages.push(page);
      // No need to draw the rest when it is clear already that it won't fit.
      if (aim.kind === "size" && size > aim.bytes && at < LADDER.length - 1) break;
    }
    if (aim.kind === "size" && size > aim.bytes && at < LADDER.length - 1) {
      at += 1;
      continue;
    }
    const bytes = await ask<Bytes>({ type: "pictures", pages, resize: plan.resize }, pages.map((page) => page.jpeg.buffer), signal);
    return { bytes, level };
  }
}

/** Follows the plan and never hands back a file that is larger than the original, unless its pages were given a new size. */
export async function runPlan(file: File, pdf: PDFDocumentProxy, facts: PdfFacts, plan: Plan, signal: AbortSignal, onStep: (step: Step) => void): Promise<Outcome> {
  const goal = plan.aim.kind === "size" ? plan.aim.bytes : Infinity;
  const asBlob = (bytes: Bytes) => new Blob([bytes], { type: "application/pdf" });
  let best: Outcome | null = null;

  if (!facts.encrypted && plan.pictures !== "always") {
    onStep({ label: "Reading the PDF", done: 0, total: 0 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const step = (done: number, total: number) => onStep({ label: "Shrinking pictures", done, total });
    const offscreen = typeof OffscreenCanvas !== "undefined";
    try {
      const result = offscreen
        ? await ask<CompressResult>({ type: "compress", bytes, aim: plan.aim, resize: plan.resize }, [bytes.buffer], signal, step)
        : await compressPdf(bytes, plan.aim, plan.resize, browserRecode, step);
      best = { blob: asBlob(result.bytes), method: result.pictures > 0 ? "images" : "packed", level: result.level, pictures: result.pictures, reached: result.bytes.length <= goal };
    } catch (problem) {
      if (signal.aborted || plan.pictures === "never") throw problem;
      // Some PDFs are broken in ways that a viewer forgives and an editor does not. Their pages can still be drawn.
    }
  }

  if (plan.pictures === "always" || facts.encrypted || !best || (!best.reached && plan.pictures === "if-needed")) {
    const { bytes, level } = await asPictures(pdf, plan, signal, onStep);
    const reached = bytes.length <= goal;
    // Pages without photos are often larger as pictures. Then the text version is better in both ways.
    if (!best || (!best.reached && bytes.length < best.blob.size)) best = { blob: asBlob(bytes), method: "pages", level, pictures: pdf.numPages, reached };
  }
  if (signal.aborted) throw stopped();
  if (plan.resize === "keep" && best.blob.size >= file.size) return { blob: file, method: "unchanged", level: null, pictures: 0, reached: file.size <= goal };
  return best;
}
