import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Work on the left, choices on the right. On a phone the button of the tool stays in reach above the bar at the bottom. */
export function ToolLayout({ children, settings, action, dragging, empty }: { children: ReactNode; settings: ReactNode; action: ReactNode; dragging?: boolean; empty?: boolean }) {
  return (
    <div className="mt-7 grid grid-cols-1 items-start gap-4 md:mt-9 lg:grid-cols-[minmax(0,1fr)_348px]">
      <div className={cn("mat min-h-[380px] rounded-[28px] border p-4 transition-colors sm:p-6 lg:min-h-[560px]", dragging && "border-coral")}>{children}</div>
      <aside className="contents lg:sticky lg:top-[84px] lg:block lg:space-y-6 lg:rounded-[28px] lg:border lg:bg-raised lg:p-6">
        <div className="space-y-5 rounded-[28px] border bg-raised p-5 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0">{settings}</div>
        <div className={cn("sticky bottom-[calc(94px+env(safe-area-inset-bottom))] z-20 rounded-[22px] bg-canvas/90 p-2 backdrop-blur-xl lg:static lg:rounded-none lg:bg-transparent lg:p-0 lg:backdrop-blur-none", empty && "max-lg:hidden")}>{action}</div>
      </aside>
    </div>
  );
}

/** What the table shows before there is anything on it. */
export function EmptyTable({ picture, title, children }: { picture: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="grid min-h-[348px] grid-cols-1 place-items-center text-center lg:min-h-[510px]">
      <div className="w-full">
        <div className="mx-auto h-[200px] w-[300px] max-w-full md:h-[240px] md:w-[340px]">{picture}</div>
        <p className="mt-6 text-lg font-semibold tracking-[-0.02em]">{title}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2.5">{children}</div>
      </div>
    </div>
  );
}
