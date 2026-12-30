"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Download, LoaderCircle, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/format";
import { canShare, save, share } from "@/lib/save";
import { SPRING } from "@/lib/utils";
import type { ReactNode } from "react";

export type ExportState =
  | { status: "idle" }
  | { status: "working"; done: number; total: number; label?: string }
  | { status: "done"; blob: Blob; name: string; detail: string }
  | { status: "failed"; message: string };

/** The button that makes the file, and what came of it. On a phone it stays in reach above the bar at the bottom. */
export function ExportPanel({ action, state, onRun, onCancel, disabled, more }: { action: string; state: ExportState; onRun: () => void; onCancel?: () => void; disabled?: boolean; more?: ReactNode }) {
  const working = state.status === "working";
  const share_ = state.status === "done" && canShare(state.blob, state.name);
  return (
    <div className="space-y-3" aria-live="polite">
      <AnimatePresence initial={false} mode="popLayout">
        {state.status === "done" ? (
          <motion.div key="done" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING} className="rounded-2xl border border-emerald/35 bg-emerald/10 p-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-emerald text-[#02180f]"><Check className="size-3.5" strokeWidth={3} aria-hidden="true" /></span>
              <div className="min-w-0">
                <p className="text-sm font-semibold break-words">{state.name}</p>
                <p className="mt-0.5 text-[13px] text-muted">{state.detail}, <span className="font-mono text-ink tabular-nums">{formatBytes(state.blob.size)}</span></p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" className="flex-1" onClick={() => save(state.blob, state.name)}><Download /> Save again</Button>
              {more}
              {share_ ? <Button size="sm" className="flex-1" onClick={() => void share(state.blob, state.name)}><Share2 /> Share</Button> : null}
            </div>
          </motion.div>
        ) : null}
        {state.status === "failed" ? <motion.p key="failed" role="alert" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-2xl bg-raised-2 p-4 text-sm font-medium text-coral-ink">{state.message}</motion.p> : null}
      </AnimatePresence>
      <Button variant="primary" size="lg" className="relative w-full overflow-hidden" disabled={disabled || working} onClick={onRun}>
        {working ? (
          <>
            <motion.span aria-hidden="true" className="absolute inset-0 origin-left bg-black/15" initial={{ scaleX: 0 }} animate={{ scaleX: state.total > 0 ? state.done / state.total : 0 }} transition={SPRING} />
            <LoaderCircle className="relative animate-spin" />
            <span className="relative">{state.label ?? `Page ${Math.min(state.done + 1, state.total)} of ${state.total}`}</span>
          </>
        ) : (
          action
        )}
      </Button>
      {working && onCancel ? <Button variant="ghost" size="sm" className="w-full" onClick={onCancel}>Cancel</Button> : null}
    </div>
  );
}
