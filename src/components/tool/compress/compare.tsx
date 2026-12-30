"use client";

import { ChevronLeft, ChevronRight, MoveHorizontal, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { release } from "@/lib/image/canvas";
import { drawPage } from "@/lib/pdf/document";
import { cn } from "@/lib/utils";

const ZOOM = 2.5;

/** One page, drawn sharp for the size at which it is shown. The old picture stays until the new one is ready. */
function PageCanvas({ pdf, number, width, onSize, className }: { pdf: PDFDocumentProxy; number: number; width: number; onSize?: (ratio: number) => void; className?: string }) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (width < 10) return;
    let current = true;
    const element = holder.current;
    void (async () => {
      const page = await pdf.getPage(Math.min(number, pdf.numPages));
      const size = page.getViewport({ scale: 1 });
      onSize?.(size.width / size.height);
      const dots = Math.min(2, window.devicePixelRatio || 1);
      const canvas = await drawPage(page, (width * dots) / size.width);
      if (!current || !element) return release(canvas);
      canvas.className = "block size-full";
      const old = element.firstElementChild;
      element.replaceChildren(canvas);
      if (old instanceof HTMLCanvasElement) release(old);
    })().catch(() => undefined);
    return () => {
      current = false;
    };
  }, [pdf, number, width, onSize]);
  useEffect(() => {
    const element = holder.current;
    return () => {
      if (element?.firstElementChild instanceof HTMLCanvasElement) release(element.firstElementChild);
    };
  }, []);
  return <div ref={holder} className={className} />;
}

function Tag({ children, className }: { children: string; className?: string }) {
  return <span className={cn("pointer-events-none absolute bottom-3 z-10 rounded-full bg-[#12141d]/85 px-3 py-1 text-xs font-semibold text-white", className)}>{children}</span>;
}

/**
 * The same page before and after, one over the other, with a divider to drag across. That shows a difference in a letter better than two
 * small pages side by side. Only when the paper itself has changed do the pages stand next to each other.
 */
export function Compare({ before, after, busy }: { before: PDFDocumentProxy; after: PDFDocumentProxy | null; busy: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ width: 0, height: 0 });
  const [number, setNumber] = useState(1);
  const [divider, setDivider] = useState(50);
  const [zoomed, setZoomed] = useState(false);
  const [pan, setPan] = useState({ x: 0.5, y: 0.35 });
  const [ratios, setRatios] = useState<{ before: number; after: number | null }>({ before: 210 / 297, after: null });
  const gesture = useRef<{ kind: "divider" | "pan"; x: number; y: number; from: { x: number; y: number } } | null>(null);
  const [setBefore] = useState(() => (ratio: number) => setRatios((old) => ({ ...old, before: ratio })));
  const [setAfter] = useState(() => (ratio: number) => setRatios((old) => ({ ...old, after: ratio })));

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => entry && setSpace({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const apart = after !== null && ratios.after !== null && Math.abs(ratios.after / ratios.before - 1) > 0.02;
  const room = apart ? (space.width - 20) / 2 : space.width;
  const width = Math.floor(Math.min(room, space.height * ratios.before));
  const height = width / ratios.before;
  const factor = zoomed && !apart ? ZOOM : 1;

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!after || event.button !== 0) return;
    const onKnob = event.target instanceof Element && event.target.closest("[data-knob]") !== null;
    gesture.current = { kind: zoomed && !onKnob ? "pan" : "divider", x: event.clientX, y: event.clientY, from: pan };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (gesture.current.kind === "divider") move(event);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!active) return;
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    if (active.kind === "divider") {
      const box = event.currentTarget.getBoundingClientRect();
      setDivider(clamp((event.clientX - box.left) / box.width) * 100);
    } else {
      setPan({ x: clamp(active.from.x - (event.clientX - active.x) / (width * (ZOOM - 1))), y: clamp(active.from.y - (event.clientY - active.y) / (height * (ZOOM - 1))) });
    }
  }

  const layer = { width: width * factor, height: height * factor, left: -pan.x * width * (factor - 1), top: -pan.y * height * (factor - 1) };
  const button = "grid size-10 place-items-center rounded-xl text-muted transition-colors hover:bg-raised-2 hover:text-ink disabled:opacity-30 [&_svg]:size-[18px]";
  return (
    <div>
      <div ref={frame} className="grid h-[min(62dvh,640px)] place-items-center overflow-hidden">
        {apart ? (
          <div className="flex items-center gap-5">
            <div className="relative bg-white shadow-paper" style={{ width, height }}><Tag className="left-3">Before</Tag><PageCanvas pdf={before} number={number} width={width} onSize={setBefore} className="size-full" /></div>
            <div className="relative bg-white shadow-paper" style={{ width: Math.min(room, space.height * ratios.after!), aspectRatio: ratios.after! }}><Tag className="left-3">After</Tag><PageCanvas pdf={after} number={number} width={Math.min(room, space.height * ratios.after!)} onSize={setAfter} className="size-full" /></div>
          </div>
        ) : (
          <div onPointerDown={start} onPointerMove={move} onPointerUp={() => { gesture.current = null; }} onPointerCancel={() => { gesture.current = null; }} className={cn("relative overflow-hidden rounded-[4px] bg-white shadow-paper select-none", after && (zoomed ? "cursor-grab touch-none active:cursor-grabbing" : "cursor-ew-resize touch-pan-y"))} style={{ width, height }}>
            <div className="absolute" style={layer}><PageCanvas pdf={before} number={number} width={width * factor} onSize={setBefore} className="size-full" /></div>
            {after ? (
              <>
                <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${divider}%)` }}>
                  <div className="absolute inset-0 bg-white" />
                  <div className="absolute" style={layer}><PageCanvas pdf={after} number={number} width={width * factor} onSize={setAfter} className="size-full" /></div>
                </div>
                <Tag className={cn("left-3 transition-opacity", divider < 18 && "opacity-0")}>Before</Tag>
                <Tag className={cn("right-3 transition-opacity", divider > 82 && "opacity-0")}>After</Tag>
                <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-coral" style={{ left: `${divider}%` }} />
                <button
                  type="button"
                  data-knob
                  role="slider"
                  aria-label="Divider between before and after"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(divider)}
                  onKeyDown={(event) => {
                    const by = event.key === "ArrowLeft" ? -4 : event.key === "ArrowRight" ? 4 : 0;
                    if (by === 0) return;
                    event.preventDefault();
                    setDivider((value) => Math.min(100, Math.max(0, value + by)));
                  }}
                  className="absolute top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none place-items-center rounded-full bg-coral text-on-coral shadow-float"
                  style={{ left: `${divider}%` }}
                >
                  <MoveHorizontal className="size-5" />
                </button>
              </>
            ) : null}
            {busy ? <div className="pointer-events-none absolute inset-x-0 top-0 h-1 overflow-hidden bg-coral/25"><div className="h-full w-1/3 animate-[slide_1.1s_ease-in-out_infinite] bg-coral" /></div> : null}
          </div>
        )}
      </div>
      <div className="mt-4 flex items-center justify-center gap-1">
        <button type="button" aria-label="Previous page" disabled={number === 1} onClick={() => setNumber(number - 1)} className={button}><ChevronLeft /></button>
        <p className="min-w-[96px] text-center font-mono text-xs text-muted tabular-nums">{number} / {before.numPages}</p>
        <button type="button" aria-label="Next page" disabled={number >= before.numPages} onClick={() => setNumber(number + 1)} className={button}><ChevronRight /></button>
        <button type="button" aria-label={zoomed ? "Zoom out" : "Zoom in"} aria-pressed={zoomed} disabled={apart} onClick={() => setZoomed(!zoomed)} className={cn(button, "ml-2")}>{zoomed ? <ZoomOut /> : <ZoomIn />}</button>
      </div>
    </div>
  );
}
