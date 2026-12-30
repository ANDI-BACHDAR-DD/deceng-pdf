"use client";

import { ImageUp, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { makeCanvas, readPixels, release } from "@/lib/image/canvas";
import { hasTransparency, inkBox, liftInk } from "@/lib/image/signature";
import { cn } from "@/lib/utils";

interface Dot {
  x: number;
  y: number;
  /** Width of the line here. A fast pen draws a thin one. */
  width: number;
}

const INKS = [{ name: "Blue", value: "#1e3a8a" }, { name: "Black", value: "#111318" }] as const;
/** Pictures stay well below what the account accepts, and are sharp enough for print. */
const MAX_WIDTH = 900;
const MAX_TEXT = 480_000;

function paint(context: CanvasRenderingContext2D, strokes: readonly Dot[][], ink: string, scale: number) {
  context.strokeStyle = ink;
  context.fillStyle = ink;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const dots of strokes) {
    if (dots.length === 1) {
      const dot = dots[0]!;
      context.beginPath();
      context.arc(dot.x * scale, dot.y * scale, dot.width * scale * 0.6, 0, Math.PI * 2);
      context.fill();
      continue;
    }
    // Curves from middle to middle, bent by the points between them: no corners, whatever the hand did.
    for (let i = 1; i < dots.length; i += 1) {
      const [before, from, to] = [dots[i - 2] ?? dots[i - 1]!, dots[i - 1]!, dots[i]!];
      context.beginPath();
      context.lineWidth = ((from.width + to.width) / 2) * scale;
      context.moveTo(((before.x + from.x) / 2) * scale, ((before.y + from.y) / 2) * scale);
      context.quadraticCurveTo(from.x * scale, from.y * scale, ((from.x + to.x) / 2) * scale, ((from.y + to.y) / 2) * scale);
      context.stroke();
    }
  }
}

/** Cuts a canvas down to its ink and turns it into a PNG that is small enough to keep. */
function toPng(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D): string | null {
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const box = inkBox({ data: image.data as Uint8ClampedArray<ArrayBuffer>, width: canvas.width, height: canvas.height });
  if (!box) return null;
  for (let width = Math.min(MAX_WIDTH, box.width); width > 100; width = Math.round(width * 0.75)) {
    const small = makeCanvas(width, Math.max(1, Math.round((box.height * width) / box.width)));
    small.context.imageSmoothingQuality = "high";
    small.context.drawImage(canvas, box.x, box.y, box.width, box.height, 0, 0, small.canvas.width, small.canvas.height);
    const url = small.canvas.toDataURL("image/png");
    release(small.canvas);
    if (url.length < MAX_TEXT) return url;
  }
  return null;
}

export function SignaturePad({ open, onOpenChange, onDone, kept }: { open: boolean; onOpenChange: (open: boolean) => void; onDone: (dataUrl: string) => void; kept: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Dot[][]>([]);
  const last = useRef({ time: 0, width: 3 });
  const file = useRef<HTMLInputElement>(null);
  const [count, setCount] = useState(0);
  const [ink, setInk] = useState<string>(INKS[0].value);
  const [problem, setProblem] = useState<string | null>(null);

  const redraw = useCallback(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const dots = window.devicePixelRatio || 1;
    const { width, height } = element.getBoundingClientRect();
    if (element.width !== Math.round(width * dots)) {
      element.width = Math.round(width * dots);
      element.height = Math.round(height * dots);
    }
    context.clearRect(0, 0, element.width, element.height);
    paint(context, strokes.current, ink, dots);
  }, [ink]);

  useEffect(redraw, [redraw, count]);
  useEffect(() => {
    if (!open) return;
    strokes.current = [];
    setCount(0);
    setProblem(null);
  }, [open]);

  function add(event: PointerEvent<HTMLCanvasElement>, first: boolean) {
    const box = event.currentTarget.getBoundingClientRect();
    const events = first ? [event.nativeEvent] : (event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent]);
    for (const { clientX, clientY, timeStamp, pressure, pointerType } of events) {
      const [x, y] = [clientX - box.left, clientY - box.top];
      const stroke = strokes.current.at(-1);
      const before = stroke?.at(-1);
      let width = 3;
      if (!first && before) {
        const distance = Math.hypot(x - before.x, y - before.y);
        if (distance < 1.5) continue;
        const speed = distance / Math.max(1, timeStamp - last.current.time);
        const wanted = pointerType === "pen" ? 1.4 + pressure * 4 : Math.max(1.5, 4.2 - speed * 1.5);
        width = last.current.width * 0.7 + wanted * 0.3;
      }
      last.current = { time: timeStamp, width };
      if (first) strokes.current.push([{ x, y, width }]);
      else stroke?.push({ x, y, width });
    }
    redraw();
  }

  function finish() {
    const element = canvas.current;
    if (!element) return;
    const { width, height } = element.getBoundingClientRect();
    const large = makeCanvas(Math.round(width * 3), Math.round(height * 3));
    paint(large.context, strokes.current, ink, 3);
    const url = toPng(large.canvas, large.context);
    release(large.canvas);
    if (url) onDone(url);
  }

  async function load(chosen: File) {
    setProblem(null);
    try {
      const picture = await readPixels(chosen, 1600);
      const clean = hasTransparency(picture) ? picture : liftInk(picture);
      const large = makeCanvas(clean.width, clean.height);
      large.context.putImageData(new ImageData(clean.data, clean.width, clean.height), 0, 0);
      const url = toPng(large.canvas, large.context);
      release(large.canvas);
      if (url) onDone(url);
      else setProblem("No ink was found in this picture. Use dark ink on plain paper.");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "This picture can't be read.");
    }
  }

  return (
    <Panel open={open} onOpenChange={onOpenChange} title="New signature" description={kept ? "Kept in your account for next time." : "Kept until this tab closes. Sign in to keep it."} className="md:w-[520px]">
      <div className="relative mt-2">
        <canvas
          ref={canvas}
          aria-label="Draw your signature here"
          className="h-[220px] w-full cursor-crosshair touch-none rounded-2xl bg-paper"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            add(event, true);
            setCount(strokes.current.length);
          }}
          onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && add(event, false)}
          onPointerUp={() => setCount(strokes.current.length)}
        />
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-6 bottom-14 border-b border-pencil/25" />
        {count === 0 ? <span className="pointer-events-none absolute inset-x-0 bottom-6 text-center text-[13px] text-pencil/55">Draw with your finger or mouse</span> : null}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <div role="group" aria-label="Ink" className="flex gap-1.5">
          {INKS.map((option) => <button key={option.value} type="button" aria-label={`${option.name} ink`} aria-pressed={ink === option.value} onClick={() => setInk(option.value)} className={cn("grid size-10 place-items-center rounded-full border-2", ink === option.value ? "border-coral" : "border-transparent")}><span className="size-6 rounded-full ring-1 ring-line-strong" style={{ background: option.value }} /></button>)}
        </div>
        <Button variant="ghost" size="sm" className="ml-auto" disabled={count === 0} onClick={() => { strokes.current.pop(); setCount(strokes.current.length); redraw(); }}><Undo2 /> Undo</Button>
        <Button variant="ghost" size="sm" disabled={count === 0} onClick={() => { strokes.current = []; setCount(0); redraw(); }}>Clear</Button>
      </div>
      <Button variant="primary" size="lg" className="mt-4 w-full" disabled={count === 0} onClick={finish}>Use this signature</Button>
      <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label="Choose a picture of your signature" onChange={(event) => { const chosen = event.target.files?.[0]; event.target.value = ""; if (chosen) void load(chosen); }} />
      <Button size="lg" className="mt-2.5 w-full" onClick={() => file.current?.click()}><ImageUp strokeWidth={1.75} /> Use a picture instead</Button>
      <p className="mt-3 text-[13px] leading-relaxed text-muted">A transparent PNG, or a photo of your signature on paper. The paper is removed for you.</p>
      {problem ? <p role="alert" className="mt-3 text-sm font-medium text-coral-ink">{problem}</p> : null}
    </Panel>
  );
}
