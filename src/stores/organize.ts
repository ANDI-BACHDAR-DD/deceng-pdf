"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { create } from "zustand";
import { isEncrypted, openPdf } from "@/lib/pdf/document";
import type { TrayFile } from "./tray";

export interface OpenDoc {
  id: string;
  file: File;
  pdf: PDFDocumentProxy;
}

export interface PageCard {
  id: string;
  /** Read out while the card is moved with the keyboard. */
  name: string;
  doc: string;
  /** Counted from 0. */
  page: number;
  turns: number;
}

interface OrganizeState {
  docs: OpenDoc[];
  pages: PageCard[];
  past: PageCard[][];
  /** Files that can't be taken apart, and why. */
  refused: Record<string, "locked" | "limited" | "damaged">;
  opening: number;
  /** Follows the tray: opens what is new, and lets go of what was taken out. */
  sync: (files: readonly TrayFile[]) => Promise<void>;
  change: (next: (pages: PageCard[]) => PageCard[]) => void;
  undo: () => void;
}

const seen = new Set<string>();

export const useOrganize = create<OrganizeState>((set, get) => ({
  docs: [],
  pages: [],
  past: [],
  refused: {},
  opening: 0,
  async sync(files) {
    const pdfs = files.filter((entry) => entry.kind === "pdf");
    const present = new Set(pdfs.map((entry) => entry.id));
    const gone = get().docs.filter((doc) => !present.has(doc.id));
    for (const id of [...seen]) if (!present.has(id)) seen.delete(id);
    if (gone.length > 0 || Object.keys(get().refused).some((id) => !present.has(id))) {
      gone.forEach((doc) => void doc.pdf.loadingTask.destroy());
      set((state) => ({
        docs: state.docs.filter((doc) => present.has(doc.id)),
        pages: state.pages.filter((page) => present.has(page.doc)),
        past: [],
        refused: Object.fromEntries(Object.entries(state.refused).filter(([id]) => present.has(id))),
      }));
    }
    const fresh = pdfs.filter((entry) => !seen.has(entry.id));
    fresh.forEach((entry) => seen.add(entry.id));
    if (fresh.length === 0) return;
    set((state) => ({ opening: state.opening + fresh.length }));
    for (const { id, file } of fresh) {
      const opened = await openPdf(file).catch(() => ({ ok: false, reason: "damaged" }) as const);
      const refuse = (why: "locked" | "limited" | "damaged") => set((state) => ({ opening: state.opening - 1, refused: { ...state.refused, [id]: why } }));
      if (!opened.ok) {
        refuse(opened.reason === "damaged" ? "damaged" : "locked");
        continue;
      }
      if (await isEncrypted(opened.pdf)) {
        void opened.pdf.loadingTask.destroy();
        refuse("limited");
        continue;
      }
      if (!seen.has(id)) {
        // Taken out of the tray while it was opening.
        void opened.pdf.loadingTask.destroy();
        set((state) => ({ opening: state.opening - 1 }));
        continue;
      }
      const cards = Array.from({ length: opened.pdf.numPages }, (_, page): PageCard => ({ id: crypto.randomUUID(), name: `Page ${page + 1} of ${file.name}`, doc: id, page, turns: 0 }));
      set((state) => ({ opening: state.opening - 1, docs: [...state.docs, { id, file, pdf: opened.pdf }], pages: [...state.pages, ...cards], past: [] }));
    }
  },
  change: (next) => set((state) => ({ pages: next(state.pages), past: [...state.past.slice(-29), state.pages] })),
  undo: () => set((state) => (state.past.length > 0 ? { pages: state.past.at(-1)!, past: state.past.slice(0, -1) } : state)),
}));
