"use client";

import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useSyncExternalStore, type ReactNode } from "react";
import { cn, SPRING } from "@/lib/utils";

const WIDE = "(min-width: 768px)";
function useWide(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/** A sheet from the bottom on a phone, where a thumb can pull it down again, and a panel from the right on a wide screen. */
export function Panel({ open, onOpenChange, title, description, children, className }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  const wide = useWide();
  const drag = useDragControls();
  const hidden = wide ? { x: "105%", y: 0 } : { x: 0, y: "105%" };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open ? (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} />
            </Dialog.Overlay>
            <Dialog.Content asChild forceMount {...(description ? {} : { "aria-describedby": undefined })}>
              <motion.div
                initial={hidden}
                animate={{ x: 0, y: 0 }}
                exit={hidden}
                transition={{ ...SPRING, damping: 34 }}
                drag={wide ? false : "y"}
                dragListener={false}
                dragControls={drag}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.8 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 110 || info.velocity.y > 600) onOpenChange(false);
                }}
                className={cn(
                  "fixed z-50 flex flex-col bg-raised text-ink shadow-float outline-none",
                  "inset-x-0 bottom-0 max-h-[86dvh] rounded-t-[28px] pb-[env(safe-area-inset-bottom)]",
                  "md:inset-x-auto md:inset-y-3 md:right-3 md:max-h-none md:w-[400px] md:rounded-[24px] md:pb-0",
                  className,
                )}
              >
                <div className="shrink-0 touch-none md:touch-auto" onPointerDown={(event) => !wide && drag.start(event)}>
                  <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line-strong md:hidden" />
                  <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3 md:px-6 md:pt-6">
                    <div>
                      <Dialog.Title className="text-lg font-semibold tracking-[-0.01em]">{title}</Dialog.Title>
                      {description ? <Dialog.Description className="mt-1 text-sm text-muted">{description}</Dialog.Description> : null}
                    </div>
                    <Dialog.Close aria-label="Close" className="-mr-1.5 grid size-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-raised-2 hover:text-ink" onPointerDown={(event) => event.stopPropagation()}>
                      <X className="size-[18px]" />
                    </Dialog.Close>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 md:px-6">{children}</div>
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        ) : null}
      </AnimatePresence>
    </Dialog.Root>
  );
}
