"use client";

import { Slider } from "radix-ui";
import { useId } from "react";

export function SliderField({ label, value, onChange, onCommit, min, max, step = 1, format }: { label: string; value: number; onChange: (value: number) => void; onCommit?: (value: number) => void; min: number; max: number; step?: number; format: (value: number) => string }) {
  const id = useId();
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[13px]"><span id={id} className="font-medium text-muted">{label}</span><span className="font-mono tabular-nums">{format(value)}</span></div>
      <Slider.Root value={[value]} min={min} max={max} step={step} onValueChange={([next]) => next !== undefined && onChange(next)} onValueCommit={([next]) => next !== undefined && onCommit?.(next)} className="relative flex h-9 touch-none items-center select-none">
        <Slider.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-raised-2"><Slider.Range className="absolute h-full bg-coral" /></Slider.Track>
        <Slider.Thumb aria-labelledby={id} aria-valuetext={format(value)} className="block size-6 cursor-grab rounded-full border-[3px] border-coral bg-raised shadow-[0_2px_6px_rgb(0_0_0/0.35)] transition-[scale] hover:scale-110 active:cursor-grabbing" />
      </Slider.Root>
    </div>
  );
}
