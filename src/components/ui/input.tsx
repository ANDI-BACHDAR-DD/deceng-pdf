import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Field({ label, hint, className, ...props }: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-muted">{label}</span>
      <input
        className={cn(
          // 16px on phones: anything smaller makes iOS zoom into the page.
          "h-12 w-full rounded-xl border border-line-strong bg-canvas px-3.5 text-base text-ink transition-colors placeholder:text-faint hover:border-faint focus:border-indigo focus:outline-2 focus:outline-offset-0 focus:outline-indigo/50 sm:text-[15px]",
          className,
        )}
        {...props}
      />
      {hint ? <span className="mt-1.5 block text-xs text-faint">{hint}</span> : null}
    </label>
  );
}
