"use client";

import { ChevronLeft, ChevronRight, CopyCheck, X } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { release } from "@/lib/image/canvas";
import { drawPage } from "@/lib/pdf/document";
import { ANGLE, watermarkSpots, type Watermark } from "@/lib/pdf/stamp";
import { cn } from "@/lib/utils";

/** A signature on a page, in shares of the page as it is seen. */
export interface Stamp {
  id: string;
  dataUrl: string;
  page: number;
  x: number;
  y: number;
  width: number;
  /** Width of the picture divided by its height. */
  ratio: number;
}

export const MARK_FONT = "Deceng Mark";
let font: Promise<unknown> | null = null;
/** The typeface that goes into the PDF, so that the preview is as wide as the result. */
export function loadMarkFont(): Promise<unknown> {
  font ??= new FontFace(MARK_FONT, "url(/fonts/inter-mark.ttf)").load().then((face) => document.fonts.add(face));
  return font;
}
export function textWidth(text: string): number {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return text.length * 0.6;
  context.font = `100px "${MARK_FONT}"`;
  return context.measureText(text).width / 100;
}

function StampBox({ stamp, page, active, onActivate, onChange, onRemove, onRepeat, repeatable }: { stamp: Stamp; page: { width: number; height: number }; active: boolean; onActivate: () => void; onChange: (stamp: Stamp) => void; onRemove: () => void; onRepeat: () => void; repeatable: boolean }) {
  const gesture = useRef<{ kind: "move" | "size"; x: number; y: number; from: Stamp } | null>(null);
  const height = (stamp.width * page.width) / stamp.ratio / page.height;

  /** Keeps at least a part of the signature on the page. */
  function settle(next: Stamp): Stamp {
    const width = Math.min(1, Math.max(0.04, next.width));
    const tall = (width * page.width) / next.ratio / page.height;
    return { ...next, width, x: Math.min(1 - width * 0.3, Math.max(-width * 0.7, next.x)), y: Math.min(1 - tall * 0.3, Math.max(-tall * 0.7, next.y)) };
  }
  function start(event: PointerEvent<HTMLElement>, kind: "move" | "size") {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    onActivate();
    gesture.current = { kind, x: event.clientX, y: event.clientY, from: stamp };
  }
  function move(event: PointerEvent<HTMLElement>) {
    const now = gesture.current;
    if (!now) return;
    event.stopPropagation();
    const [dx, dy] = [(event.clientX - now.x) / page.width, (event.clientY - now.y) / page.height];
    onChange(settle(now.kind === "move" ? { ...now.from, x: now.from.x + dx, y: now.from.y + dy } : { ...now.from, width: now.from.width + dx }));
  }
  const end = () => {
    gesture.current = null;
  };
  function press(event: KeyboardEvent) {
    const step = event.shiftKey ? 0.03 : 0.005;
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (by) onChange(settle({ ...stamp, x: stamp.x + by[0]!, y: stamp.y + by[1]! }));
    else if (event.key === "+" || event.key === "-") onChange(settle({ ...stamp, width: stamp.width * (event.key === "+" ? 1.05 : 0.95) }));
    else if (event.key === "Delete" || event.key === "Backspace") onRemove();
    else return;
    event.preventDefault();
  }
  const round = "absolute grid size-8 place-items-center rounded-full bg-ink text-canvas shadow-float [&_svg]:size-4";
  return (
    <div className="absolute" style={{ left: `${stamp.x * 100}%`, top: `${stamp.y * 100}%`, width: `${stamp.width * 100}%`, height: `${height * 100}%` }} onPointerDown={(event) => event.stopPropagation()}>
      <button type="button" aria-label="Signature. Move with the arrow keys, size with plus and minus, remove with delete." onFocus={onActivate} onKeyDown={press} onPointerDown={(event) => start(event, "move")} onPointerMove={move} onPointerUp={end} onPointerCancel={end} className={cn("absolute inset-0 cursor-grab touch-none rounded-[3px] outline-offset-2 active:cursor-grabbing", active ? "outline-2 outline-coral" : "outline-1 outline-transparent hoverable:hover:outline-coral/60")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={stamp.dataUrl} alt="" draggable={false} className="size-full select-none" />
      </button>
      {active ? (
        <>
          <button type="button" aria-label="Remove this signature" onClick={onRemove} className={cn(round, "-top-5 -right-5")}><X /></button>
          {repeatable ? <button type="button" aria-label="Put it on every page" title="Put it on every page" onClick={onRepeat} className={cn(round, "-top-5 right-5")}><CopyCheck /></button> : null}
          <span role="presentation" onPointerDown={(event) => start(event, "size")} onPointerMove={move} onPointerUp={end} onPointerCancel={end} className="absolute -right-4 -bottom-4 grid size-9 cursor-nwse-resize touch-none place-items-center"><span className="size-4 rounded-full border-[3px] border-white bg-coral shadow-[0_1px_5px_rgb(0_0_0/0.5)]" /></span>
        </>
      ) : null}
    </div>
  );
}

export function PageStage({ pdf, number, onNumber, stamps, onStamps, active, onActive, watermark, fontReady }: { pdf: PDFDocumentProxy; number: number; onNumber: (number: number) => void; stamps: Stamp[]; onStamps: (change: (stamps: Stamp[]) => Stamp[]) => void; active: string | null; onActive: (id: string | null) => void; watermark: Watermark | null; fontReady: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ width: 0, height: 0 });
  const [size, setSize] = useState({ width: 210, height: 297 });

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => entry && setSpace({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // On a phone, the signatures are listed below the page. A new one brings the page back into view.
  const count = stamps.length;
  const before = useRef(count);
  useEffect(() => {
    if (count > before.current) frame.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    before.current = count;
  }, [count]);

  const factor = Math.min(space.width / size.width, space.height / size.height);
  const page = { width: size.width * factor, height: size.height * factor };

  useEffect(() => {
    if (space.width < 10) return;
    let current = true;
    const element = holder.current;
    void (async () => {
      const source = await pdf.getPage(number);
      const { width, height } = source.getViewport({ scale: 1 });
      if (!current) return;
      setSize({ width, height });
      const dots = Math.min(2, window.devicePixelRatio || 1);
      const canvas = await drawPage(source, Math.min(space.width / width, space.height / height) * dots);
      if (!current || !element) return release(canvas);
      canvas.className = "block size-full";
      const old = element.firstElementChild;
      element.replaceChildren(canvas);
      if (old instanceof HTMLCanvasElement) release(old);
    })().catch(() => undefined);
    return () => {
      current = false;
    };
  }, [pdf, number, space]);

  const text = watermark?.text.trim() ?? "";
  const mark = watermark && text && fontReady ? watermarkSpots(size, watermark, textWidth(text)) : null;
  const arrow = "grid size-10 place-items-center rounded-xl text-muted transition-colors hover:bg-raised-2 hover:text-ink disabled:opacity-30 [&_svg]:size-[18px]";
  return (
    <div>
      <div ref={frame} className="grid aspect-[210/297] max-h-[max(420px,62dvh)] w-full scroll-my-24 place-items-center" onPointerDown={() => onActive(null)}>
        <div className="relative bg-white shadow-paper" style={page}>
          <div ref={holder} className="size-full" />
          {mark && watermark ? (
            <svg viewBox={`0 0 ${size.width} ${size.height}`} className="pointer-events-none absolute inset-0 size-full overflow-hidden" aria-hidden="true">
              {mark.spots.map((spot, index) => <text key={index} transform={`translate(${spot.x} ${spot.y}) rotate(${-ANGLE})`} y={mark.size * 0.36} textAnchor="middle" fontFamily={MARK_FONT} fontSize={mark.size} fill={watermark.color} fillOpacity={watermark.opacity}>{text}</text>)}
            </svg>
          ) : null}
          {stamps.filter((stamp) => stamp.page === number).map((stamp) => (
            <StampBox
              key={stamp.id}
              stamp={stamp}
              page={page}
              active={active === stamp.id}
              repeatable={pdf.numPages > 1}
              onActivate={() => onActive(stamp.id)}
              onChange={(next) => onStamps((list) => list.map((item) => (item.id === stamp.id ? next : item)))}
              onRemove={() => onStamps((list) => list.filter((item) => item.id !== stamp.id))}
              onRepeat={() => onStamps((list) => [...list, ...Array.from({ length: pdf.numPages }, (_, i) => i + 1).filter((other) => !list.some((item) => item.page === other && item.dataUrl === stamp.dataUrl)).map((other) => ({ ...stamp, id: crypto.randomUUID(), page: other }))])}
            />
          ))}
        </div>
      </div>
      <div className="mt-4 flex items-center justify-center gap-1">
        <button type="button" aria-label="Previous page" disabled={number === 1} onClick={() => onNumber(number - 1)} className={arrow}><ChevronLeft /></button>
        <p className="min-w-[96px] text-center font-mono text-xs text-muted tabular-nums">{number} / {pdf.numPages}</p>
        <button type="button" aria-label="Next page" disabled={number >= pdf.numPages} onClick={() => onNumber(number + 1)} className={arrow}><ChevronRight /></button>
      </div>
    </div>
  );
}
