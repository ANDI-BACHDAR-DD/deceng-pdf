"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { isPage, scale, type Point, type Quad } from "@/lib/scan/geometry";
import { cn } from "@/lib/utils";
import type { ScanPage } from "@/stores/scan";

const NAMES = ["Top left", "Top right", "Bottom right", "Bottom left"] as const;
const ZOOM = 3;
const LOUPE = 124;

/** The photo with a handle on every corner of the paper. While one is dragged, a loupe shows what the finger covers. */
export function CornerEditor({ page, onChange }: { page: ScanPage; onChange: (corners: Quad) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Quad | null>(null);
  const [held, setHeld] = useState<number | null>(null);
  const corners = draft ?? page.corners;
  const ratio = page.width / page.height;

  function moved(index: number, to: Point): Quad | null {
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    const next = corners.map((corner, i) => (i === index ? { x: clamp(to.x), y: clamp(to.y) } : corner)) as unknown as Quad;
    return isPage(scale(next, page.width, page.height)) ? next : null;
  }

  function drag(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (held !== index || !box.current) return;
    const area = box.current.getBoundingClientRect();
    const next = moved(index, { x: (event.clientX - area.left) / area.width, y: (event.clientY - area.top) / area.height });
    if (next) setDraft(next);
  }

  function drop() {
    setHeld(null);
    if (draft) onChange(draft);
    setDraft(null);
  }

  function nudge(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.shiftKey ? 0.02 : 0.003;
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!by) return;
    event.preventDefault();
    const from = corners[index] as Point;
    const next = moved(index, { x: from.x + by[0]!, y: from.y + by[1]! });
    if (next) onChange(next);
  }

  const line = corners.map(({ x, y }) => `${x * 100},${y * 100}`).join(" L");
  const point = held === null ? null : (corners[held] as Point);

  return (
    <div className="grid size-full min-h-0 place-items-center [container-type:size]">
      <div ref={box} className="relative select-none" style={{ aspectRatio: ratio, width: `min(100cqw, calc(100cqh * ${ratio}))` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={page.sourceUrl} alt="The photo as it was taken" draggable={false} className="size-full rounded-lg" />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
          <path d={`M0,0H100V100H0Z M${line}Z`} fillRule="evenodd" fill="rgb(9 10 15 / 0.58)" />
          <path d={`M${line}Z`} fill="none" stroke="#f43f5e" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        {corners.map((corner, index) => (
          <button
            key={index}
            type="button"
            aria-label={`${NAMES[index]} corner. Move it with the arrow keys.`}
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              event.currentTarget.focus({ preventScroll: true });
              setHeld(index);
            }}
            onPointerMove={(event) => drag(event, index)}
            onPointerUp={drop}
            onPointerCancel={drop}
            onKeyDown={(event) => nudge(event, index)}
            className="group absolute grid size-12 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-full active:cursor-grabbing"
            style={{ left: `${corner.x * 100}%`, top: `${corner.y * 100}%` }}
          >
            <span className={cn("rounded-full border-[3px] border-white bg-coral shadow-[0_2px_8px_rgb(0_0_0/0.5)] transition-[width,height] duration-150", held === index ? "size-3" : "size-[22px] group-hover:size-[26px]")} />
          </button>
        ))}
        {point ? (
          <div aria-hidden="true" className={cn("pointer-events-none absolute top-3 z-10 overflow-hidden rounded-full border-[3px] border-white bg-black shadow-float", point.x < 0.5 ? "right-3" : "left-3")} style={{ width: LOUPE, height: LOUPE }}>
            <div className="absolute" style={{ width: `${ZOOM * 100}cqw`, aspectRatio: ratio, maxWidth: `calc(100cqh * ${ratio * ZOOM})`, left: "50%", top: "50%", translate: `${-point.x * 100}% ${-point.y * 100}%` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={page.sourceUrl} alt="" draggable={false} className="size-full max-w-none" />
            </div>
            <span className="absolute top-1/2 left-1/2 h-px w-8 -translate-x-1/2 bg-coral" />
            <span className="absolute top-1/2 left-1/2 h-8 w-px -translate-y-1/2 bg-coral" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
