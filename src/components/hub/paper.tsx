import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A sheet of paper. Paper is white in both themes: it is the document, not the interface. */
export function Paper({ className, style, children }: { className?: string; style?: CSSProperties; children?: ReactNode }) {
  return <div className={cn("relative aspect-[210/297] overflow-hidden rounded-[4px] bg-paper text-pencil shadow-paper", className)} style={style}>{children}</div>;
}

/** Lines of writing, by their length in percent. */
export function Lines({ widths, className }: { widths: readonly number[]; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-[5px]", className)}>
      {widths.map((width, index) => <span key={index} className="h-[3px] rounded-full bg-pencil/20" style={{ width: `${width}%` }} />)}
    </div>
  );
}

export function Stamp({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 60" className={className} fill="none" stroke="#4f46e5" aria-hidden="true">
      <circle cx="30" cy="30" r="27" strokeWidth="2.4" />
      <circle cx="30" cy="30" r="18.5" strokeWidth="1.4" />
      <path d="m30 20 2.9 6.2 6.8.8-5 4.6 1.3 6.7-6-3.3-6 3.3 1.3-6.7-5-4.6 6.8-.8Z" fill="#4f46e5" stroke="none" />
    </svg>
  );
}

export const SIGNATURE = "M4 34c9-3 16-27 23-27 6 0-7 30-1 30 7 0 9-19 15-19 4 0-2 13 3 13 6 0 7-12 12-12 4 0-1 11 4 11 7 0 10-16 16-16 5 0-3 17 6 16 9-1 14-8 24-10";

export function Table({ rows, className }: { rows: number; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-[2px] border border-pencil/15", className)}>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className={cn("grid grid-cols-[1.6fr_1fr_1fr] gap-x-1.5 px-1.5 py-[4.5px]", row === 0 ? "bg-[#0f9f70]" : row % 2 === 0 ? "bg-pencil/[0.06]" : "")}>
          {[70 + ((row * 17) % 30), 60, 45 + ((row * 23) % 45)].map((width, cell) => (
            <span key={cell} className={cn("h-[3px] rounded-full", row === 0 ? "bg-white/90" : "bg-pencil/25", cell > 0 && "justify-self-end")} style={{ width: `${width}%` }} />
          ))}
        </div>
      ))}
    </div>
  );
}
