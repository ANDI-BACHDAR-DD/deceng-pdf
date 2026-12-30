"use client";

import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { makeCanvas, release, toBlob } from "@/lib/image/canvas";

type PdfJs = typeof import("pdfjs-dist");
let library: Promise<PdfJs> | null = null;

/** The build for older browsers too: phones in use are often a few years behind. */
function pdfjs(): Promise<PdfJs> {
  library ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((module) => {
    const loaded = module as PdfJs;
    loaded.GlobalWorkerOptions.workerSrc = `/pdfjs/${loaded.version}/pdf.worker.min.mjs`;
    return loaded;
  });
  return library;
}

export type OpenPdf = { ok: true; pdf: PDFDocumentProxy } | { ok: false; reason: "password" | "wrong-password" | "damaged" };

export async function openPdf(file: Blob, password?: string): Promise<OpenPdf> {
  const { getDocument, version } = await pdfjs();
  const base = `/pdfjs/${version}/`;
  const task: PDFDocumentLoadingTask = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    password,
    cMapUrl: `${base}cmaps/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    iccUrl: `${base}iccs/`,
    wasmUrl: `${base}wasm/`,
  });
  try {
    return { ok: true, pdf: await task.promise };
  } catch (problem) {
    void task.destroy();
    const name = problem instanceof Error ? problem.name : "";
    return { ok: false, reason: name === "PasswordException" ? (password === undefined ? "password" : "wrong-password") : "damaged" };
  }
}

/** True for PDFs that need a password, and for those that open without one but forbid changes. */
export async function isEncrypted(pdf: PDFDocumentProxy): Promise<boolean> {
  const { info } = await pdf.getMetadata();
  return Boolean((info as { EncryptFilterName?: string | null }).EncryptFilterName);
}

/** Whether there is any text to select. A scan has none, whatever it shows. */
export async function hasText(pdf: PDFDocumentProxy): Promise<boolean> {
  for (let number = 1; number <= Math.min(5, pdf.numPages); number += 1) {
    const { items } = await (await pdf.getPage(number)).getTextContent();
    if (items.some((item) => "str" in item && item.str.trim() !== "")) return true;
  }
  return false;
}

/** iPhones refuse a larger canvas. */
export const MAX_PIXELS = 16_700_000;

/** The scale for a resolution, lowered where the picture would be larger than a phone can hold. */
export function scaleFor(page: { width: number; height: number }, dpi: number): { scale: number; dpi: number } {
  const wanted = dpi / 72;
  const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (page.width * page.height)));
  return { scale, dpi: scale === wanted ? dpi : Math.floor(scale * 72) };
}

export async function drawPage(page: PDFPageProxy, scale: number, forFile = false): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale });
  const { canvas, context } = makeCanvas(Math.max(1, Math.round(viewport.width)), Math.max(1, Math.round(viewport.height)));
  // PDFs have no background of their own. In a picture without one, the page would be see-through.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  // "print" goes on while the tab is in the background, "display" waits until somebody looks.
  await page.render({ canvas, viewport, intent: forFile ? "print" : "display" }).promise;
  return canvas;
}

export async function pageToImage(pdf: PDFDocumentProxy, number: number, format: "png" | "jpg", wantedDpi: number): Promise<{ blob: Blob; dpi: number }> {
  const page = await pdf.getPage(number);
  const { scale, dpi } = scaleFor(page.getViewport({ scale: 1 }), wantedDpi);
  const canvas = await drawPage(page, scale, true);
  const blob = await toBlob(canvas, format === "png" ? "image/png" : "image/jpeg", 0.92);
  release(canvas);
  page.cleanup();
  return { blob, dpi };
}
