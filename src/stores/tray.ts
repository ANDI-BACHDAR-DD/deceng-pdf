"use client";

import { create } from "zustand";
import { detectKind, type FileKind } from "@/lib/files";
import { plural } from "@/lib/format";

export interface TrayFile {
  id: string;
  file: File;
  kind: FileKind;
}

interface TrayState {
  files: TrayFile[];
  /** A drag with files is over the window. */
  dragging: boolean;
  sheetOpen: boolean;
  notice: string | null;
  add: (files: Iterable<File>) => Promise<TrayFile[]>;
  remove: (id: string) => void;
  clear: () => void;
  /** Puts the files with these ids in this order. The others keep their places. */
  reorder: (ids: readonly string[]) => void;
  setDragging: (dragging: boolean) => void;
  setSheetOpen: (open: boolean) => void;
  dismiss: () => void;
}

/** The files somebody is working on. They live in the memory of this tab: nothing here is written to disk or sent anywhere. */
export const useTray = create<TrayState>((set) => ({
  files: [],
  dragging: false,
  sheetOpen: false,
  notice: null,
  async add(incoming) {
    const checked = await Promise.all(
      [...incoming].map(async (file) => {
        const kind = file.size > 0 ? await detectKind(file).catch(() => null) : null;
        return { file, kind };
      }),
    );
    const accepted = checked.flatMap(({ file, kind }) => (kind ? [{ id: crypto.randomUUID(), file, kind }] : []));
    const refused = checked.filter(({ kind }) => !kind).map(({ file }) => file.name);
    const what = refused.length === 1 ? `“${refused[0]}” can't be opened` : `${plural(refused.length, "file")} can't be opened`;
    set((state) => ({
      files: [...state.files, ...accepted],
      notice: refused.length > 0 ? `${what}. Use PDF, JPG, PNG, WebP, Excel or CSV.` : null,
    }));
    return accepted;
  },
  remove: (id) => set((state) => ({ files: state.files.filter((entry) => entry.id !== id) })),
  clear: () => set({ files: [], notice: null }),
  reorder: (ids) =>
    set((state) => {
      const moved = ids.flatMap((id) => state.files.find((entry) => entry.id === id) ?? []);
      let next = 0;
      return { files: state.files.map((entry) => (ids.includes(entry.id) ? moved[next++]! : entry)) };
    }),
  setDragging: (dragging) => set({ dragging }),
  setSheetOpen: (sheetOpen) => set({ sheetOpen }),
  dismiss: () => set({ notice: null }),
}));
