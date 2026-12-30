"use client";

import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { extensionOf, type FileKind } from "@/lib/files";
import { formatBytes } from "@/lib/format";
import { cn, SPRING } from "@/lib/utils";
import { useTray, type TrayFile } from "@/stores/tray";

const TAB: Record<FileKind, string> = { pdf: "bg-coral text-on-coral", image: "bg-[#4f46e5] text-white", sheet: "bg-emerald text-[#02180f]" };

export function FileBadge({ entry, className }: { entry: TrayFile; className?: string }) {
  return (
    <span className={cn("grid h-11 w-9 shrink-0 place-items-end rounded-[5px] bg-paper p-[3px] shadow-paper", className)} aria-hidden="true">
      <span className={cn("w-full rounded-[3px] py-[2px] text-center font-mono text-[8.5px] leading-none font-bold", TAB[entry.kind])}>{extensionOf(entry.file.name)}</span>
    </span>
  );
}

export function FileList({ files, className }: { files: TrayFile[]; className?: string }) {
  const remove = useTray((state) => state.remove);
  return (
    <ul className={cn("space-y-1", className)}>
      <AnimatePresence initial={false} mode="popLayout">
        {files.map((entry) => (
          <motion.li key={entry.id} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={SPRING} className="flex items-center gap-3.5 rounded-xl py-2">
            <FileBadge entry={entry} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium" title={entry.file.name}>{entry.file.name}</span>
              <span className="font-mono text-xs text-faint tabular-nums">{formatBytes(entry.file.size)}</span>
            </span>
            <button type="button" onClick={() => remove(entry.id)} aria-label={`Remove ${entry.file.name}`} className="grid size-10 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-raised-2 hover:text-ink">
              <X className="size-4" />
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
