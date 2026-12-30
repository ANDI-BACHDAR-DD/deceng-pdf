"use client";

import { create } from "zustand";
import { encodePixels, readPixels } from "@/lib/image/canvas";
import type { PaperSize } from "@/lib/pdf/layout";
import type { PageImage } from "@/lib/pdf/images-to-pdf";
import { findPageShares } from "@/lib/scan/detect";
import { inset, scale, sheetSize, turn, type Quad } from "@/lib/scan/geometry";
import type { ScanFilter } from "@/lib/scan/pixels";
import { runScan } from "@/lib/studio-worker";

export interface ScanPage {
  id: string;
  name: string;
  source: Blob;
  sourceUrl: string;
  /** Size of the photo, upright. */
  width: number;
  height: number;
  /** Shares of the width and height of the photo. */
  corners: Quad;
  /** The corners came from the page itself and not from a guess. */
  found: boolean;
  filter: ScanFilter;
  preview: { url: string; width: number; height: number } | null;
  failed: boolean;
}

interface ScanState {
  pages: ScanPage[];
  /** Photos that are on their way in. */
  loading: number;
  filter: ScanFilter;
  editing: string | null;
  /** Files of the tray that were taken over, so that a deleted page does not come back. */
  taken: ReadonlySet<string>;
  add: (photos: readonly { blob: Blob; name: string; trayId?: string }[]) => Promise<string[]>;
  setCorners: (id: string, corners: Quad) => void;
  setFilter: (id: string, filter: ScanFilter) => void;
  setFilterForAll: (filter: ScanFilter) => void;
  rotate: (id: string) => void;
  remove: (id: string) => void;
  reorder: (ids: readonly string[]) => void;
  clear: () => void;
  edit: (id: string | null) => void;
}

/** Large enough to judge the text in the editor, small enough to be there at once. */
const PREVIEW_SOURCE = 2000;
const PREVIEW_RESULT = 1300;
/** A phone photo has more pixels than a printed page can show. This is A4 at 300 DPI, with some room for the table around it. */
const MAX_SOURCE = 4200;

/** Enough to place a corner to within half a millimeter on an A4 sheet. */
export const DETECTION = 480;

const WHOLE: Quad = inset(1, 1, 0);
const latest = new Map<string, number>();
let line: Promise<unknown> = Promise.resolve();
/** One after the other, for the sake of memory. */
const inLine = <T,>(job: () => Promise<T>): Promise<T> => {
  const result = line.then(job);
  line = result.catch(() => undefined);
  return result;
};


export const useScan = create<ScanState>((set, get) => {
  const change = (id: string, patch: Partial<ScanPage>) => set((state) => ({ pages: state.pages.map((page) => (page.id === id ? { ...page, ...patch } : page)) }));

  /** Draws the preview again. When several changes come in quickly, only the last one is drawn. */
  function refresh(id: string): void {
    const ticket = (latest.get(id) ?? 0) + 1;
    latest.set(id, ticket);
    void inLine(async () => {
      const page = get().pages.find((candidate) => candidate.id === id);
      if (!page || latest.get(id) !== ticket) return;
      try {
        const source = await readPixels(page.source, PREVIEW_SOURCE);
        const result = await runScan({ source, corners: page.corners, filter: page.filter, longSide: PREVIEW_RESULT, paper: "fit", bits: false });
        if (result.kind !== "pixels" || latest.get(id) !== ticket) return;
        const { width, height } = result.pixels;
        const url = URL.createObjectURL(await encodePixels(result.pixels, "image/jpeg", 0.88));
        const old = get().pages.find((candidate) => candidate.id === id)?.preview;
        change(id, { preview: { url, width, height }, failed: false });
        if (old) URL.revokeObjectURL(old.url);
      } catch {
        change(id, { failed: true });
      }
    });
  }

  function forget(page: ScanPage): void {
    latest.delete(page.id);
    URL.revokeObjectURL(page.sourceUrl);
    if (page.preview) URL.revokeObjectURL(page.preview.url);
  }

  return {
    pages: [],
    loading: 0,
    filter: "magic",
    editing: null,
    taken: new Set(),
    async add(photos) {
      set((state) => ({ loading: state.loading + photos.length, taken: new Set([...state.taken, ...photos.flatMap(({ trayId }) => trayId ?? [])]) }));
      const added: string[] = [];
      for (const photo of photos) {
        try {
          const id = await inLine(async () => {
            const small = await readPixels(photo.blob, DETECTION);
            const found = findPageShares(small);
            const bitmap = await createImageBitmap(photo.blob);
            const { width, height } = bitmap;
            bitmap.close();
            const page: ScanPage = {
              id: crypto.randomUUID(),
              name: photo.name,
              source: photo.blob,
              sourceUrl: URL.createObjectURL(photo.blob),
              width,
              height,
              corners: found ?? WHOLE,
              found: found !== null,
              filter: get().filter,
              preview: null,
              failed: false,
            };
            set((state) => ({ pages: [...state.pages, page] }));
            return page.id;
          });
          added.push(id);
          refresh(id);
        } catch {
          // The tray has checked the file already. One that still can't be decoded is damaged, and is left out.
        } finally {
          set((state) => ({ loading: state.loading - 1 }));
        }
      }
      return added;
    },
    setCorners(id, corners) {
      change(id, { corners });
      refresh(id);
    },
    setFilter(id, filter) {
      change(id, { filter });
      refresh(id);
    },
    setFilterForAll(filter) {
      const affected = get().pages.filter((page) => page.filter !== filter);
      set((state) => ({ filter, pages: state.pages.map((page) => ({ ...page, filter })) }));
      affected.forEach((page) => refresh(page.id));
    },
    rotate(id) {
      const page = get().pages.find((candidate) => candidate.id === id);
      if (!page) return;
      change(id, { corners: turn(page.corners) });
      refresh(id);
    },
    remove(id) {
      const page = get().pages.find((candidate) => candidate.id === id);
      if (page) forget(page);
      set((state) => ({ pages: state.pages.filter((candidate) => candidate.id !== id), editing: state.editing === id ? null : state.editing }));
    },
    reorder: (ids) => set((state) => ({ pages: ids.flatMap((id) => state.pages.find((page) => page.id === id) ?? []) })),
    clear() {
      get().pages.forEach(forget);
      set({ pages: [], editing: null });
    },
    edit: (editing) => set({ editing }),
  };
});

/** The page at the quality of the file: sharp enough to print, and never blown up far beyond what the camera saw. */
export async function finalPage(page: ScanPage, paper: PaperSize): Promise<PageImage> {
  const source = await readPixels(page.source, MAX_SOURCE);
  const seen = sheetSize(scale(page.corners, source.width, source.height), source);
  const natural = Math.max(seen.width, seen.height);
  const crisp = page.filter === "crisp";
  // Single bits have no soft edges, so letters need more of them to look round.
  const longSide = Math.round(crisp ? Math.min(3508, Math.max(2200, natural * 1.5)) : Math.min(2800, natural));
  const result = await runScan({ source, corners: page.corners, filter: page.filter, longSide, paper, bits: crisp });
  if (result.kind === "bits") return result;
  const blob = await encodePixels(result.pixels, "image/jpeg", 0.86);
  return { kind: "file", bytes: new Uint8Array(await blob.arrayBuffer()), turns: 0 };
}
