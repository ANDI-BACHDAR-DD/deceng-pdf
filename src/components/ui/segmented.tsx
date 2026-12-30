"use client";

import { motion } from "framer-motion";
import { RadioGroup } from "radix-ui";
import { useId } from "react";
import { cn, SPRING } from "@/lib/utils";

/** One choice out of a few, all of them in view. */
export function Segmented<T extends string>({ label, value, onChange, options, columns }: { label: string; value: T | null; onChange: (value: T) => void; options: readonly { value: T; label: string }[]; columns?: number }) {
  const id = useId();
  return (
    <div>
      <p id={id} className="mb-2 text-[13px] font-medium text-muted">{label}</p>
      <RadioGroup.Root aria-labelledby={id} value={value} onValueChange={(next) => onChange(next as T)} className="grid gap-1 rounded-[14px] bg-raised-2 p-1" style={{ gridTemplateColumns: `repeat(${columns ?? options.length}, minmax(0, 1fr))` }}>
        {options.map((option) => (
          <RadioGroup.Item key={option.value} value={option.value} className={cn("relative h-10 rounded-[10px] px-2 text-[13.5px] font-semibold transition-colors", value === option.value ? "text-ink" : "text-muted hover:text-ink")}>
            {value === option.value ? <motion.span layoutId={`${id}-thumb`} transition={SPRING} className="absolute inset-0 rounded-[10px] bg-raised shadow-[0_1px_3px_rgb(0_0_0/0.3)] ring-1 ring-line-strong" /> : null}
            <span className="relative block truncate">{option.label}</span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}
