"use client";

import { useRef, type ReactNode } from "react";
import { acceptFor, type FileKind } from "@/lib/files";
import { useTray } from "@/stores/tray";

const ALL: readonly FileKind[] = ["pdf", "image", "sheet"];

/** Hands a function to its child that opens the file dialog of the device. */
export function FilePicker({ kinds = ALL, children }: { kinds?: readonly FileKind[]; children: (open: () => void) => ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const add = useTray((state) => state.add);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={acceptFor(kinds)}
        aria-label="Choose files"
        onChange={(event) => {
          const chosen = [...(event.target.files ?? [])];
          // So that the same file can be chosen again after it was removed.
          event.target.value = "";
          void add(chosen);
        }}
      />
      {children(() => input.current?.click())}
    </>
  );
}
