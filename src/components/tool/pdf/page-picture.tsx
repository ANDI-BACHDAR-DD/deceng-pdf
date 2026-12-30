"use client";

import { LoaderCircle } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { release } from "@/lib/image/canvas";
import { drawPage } from "@/lib/pdf/document";
import { cn } from "@/lib/utils";

/** A page in a frame with the shape of A4, drawn when it comes into view. `turns` are quarter turns clockwise. */
export function PagePicture({ pdf, number, turns = 0, detail = 340, className }: { pdf: PDFDocumentProxy; number: number; turns?: number; detail?: number; className?: string }) {
  const holder = useRef<HTMLSpanElement>(null);
  const [ratio, setRatio] = useState(210 / 297);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    let canvas: HTMLCanvasElement | null = null;
    let current = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      void (async () => {
        const page = await pdf.getPage(number);
        const size = page.getViewport({ scale: 1 });
        if (!current) return;
        setRatio(size.width / size.height);
        canvas = await drawPage(page, detail / Math.max(size.width, size.height));
        if (!current) return release(canvas);
        canvas.className = "block size-full";
        element.replaceChildren(canvas);
        setDrawn(true);
      })().catch(() => undefined);
    }, { rootMargin: "300px" });
    observer.observe(element);
    return () => {
      current = false;
      observer.disconnect();
      if (canvas) release(canvas);
    };
  }, [pdf, number, detail]);

  const sideways = turns % 2 === 1;
  const shown = sideways ? 1 / ratio : ratio;
  return (
    <span className="grid size-full place-items-center [container-type:size]">
      <span className={cn("relative block overflow-hidden rounded-[4px] bg-white shadow-paper", className)} style={{ aspectRatio: shown, width: `min(100cqw, calc(100cqh * ${shown}))` }}>
        <span ref={holder} className="absolute top-1/2 left-1/2 block" style={{ width: sideways ? `${100 / shown}%` : "100%", height: sideways ? `${100 * shown}%` : "100%", transform: `translate(-50%, -50%) rotate(${turns * 90}deg)` }} />
        {drawn ? null : <LoaderCircle className="absolute top-1/2 left-1/2 -mt-2.5 -ml-2.5 size-5 animate-spin text-pencil/40" />}
      </span>
    </span>
  );
}
