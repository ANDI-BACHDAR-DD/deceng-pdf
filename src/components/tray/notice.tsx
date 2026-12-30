"use client";

import { AnimatePresence, motion } from "framer-motion";
import { TriangleAlert, X } from "lucide-react";
import { useEffect } from "react";
import { SPRING } from "@/lib/utils";
import { useTray } from "@/stores/tray";

export function Notice() {
  const notice = useTray((state) => state.notice);
  const dismiss = useTray((state) => state.dismiss);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(dismiss, 8000);
    return () => clearTimeout(timer);
  }, [notice, dismiss]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 bottom-[calc(96px+env(safe-area-inset-bottom))] z-[60] flex justify-center lg:bottom-6">
      <AnimatePresence>
        {notice ? (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={SPRING} className="pointer-events-auto flex max-w-[520px] items-center gap-3 rounded-2xl bg-ink py-2.5 pr-2 pl-4 text-sm font-medium text-canvas shadow-float">
            <TriangleAlert className="size-[18px] shrink-0" strokeWidth={2} aria-hidden="true" />
            <span className="min-w-0 break-words">{notice}</span>
            <button type="button" onClick={dismiss} aria-label="Dismiss" className="grid size-9 shrink-0 place-items-center rounded-full opacity-70 hover:opacity-100"><X className="size-4" /></button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
