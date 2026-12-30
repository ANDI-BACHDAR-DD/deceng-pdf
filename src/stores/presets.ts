"use client";

import { create } from "zustand";
import { cloud } from "@/lib/supabase";
import { useAccount } from "./account";

export interface SavedSignature {
  id: string;
  label: string;
  dataUrl: string;
}

export interface SavedWatermark {
  id: string;
  label: string;
  text: string;
  opacity: number;
  color: string;
}

interface PresetState {
  signatures: SavedSignature[];
  watermarks: SavedWatermark[];
  loaded: boolean;
  load: () => Promise<void>;
  addSignature: (label: string, dataUrl: string) => Promise<SavedSignature>;
  removeSignature: (id: string) => Promise<void>;
  addWatermark: (mark: Omit<SavedWatermark, "id">) => Promise<void>;
  removeWatermark: (id: string) => Promise<void>;
}

const signedIn = () => useAccount.getState().status === "signed-in";
const local = () => `local-${crypto.randomUUID()}`;
const isLocal = (id: string) => id.startsWith("local-");

/** Signatures and watermarks. In the account for those who have one, and otherwise in this tab until it closes. */
export const usePresets = create<PresetState>((set, get) => ({
  signatures: [],
  watermarks: [],
  loaded: false,
  async load() {
    if (!signedIn() || get().loaded) return;
    const db = await cloud();
    const [signatures, watermarks] = await Promise.all([
      db.from("deceng_signatures").select("id, label, data_url").order("created_at", { ascending: false }).limit(24),
      db.from("deceng_watermarks").select("id, label, watermark_text, opacity, color_hex").order("created_at", { ascending: false }).limit(24),
    ]);
    if (signatures.error || watermarks.error) throw new Error("Your saved signatures couldn't be loaded.");
    set((state) => ({
      loaded: true,
      signatures: [...state.signatures.filter(({ id }) => isLocal(id)), ...signatures.data.map((row) => ({ id: row.id, label: row.label, dataUrl: row.data_url }))],
      watermarks: [...state.watermarks.filter(({ id }) => isLocal(id)), ...watermarks.data.map((row) => ({ id: row.id, label: row.label, text: row.watermark_text, opacity: row.opacity, color: row.color_hex }))],
    }));
  },
  async addSignature(label, dataUrl) {
    let id = local();
    if (signedIn()) {
      const db = await cloud();
      const { data } = await db.from("deceng_signatures").insert({ label, data_url: dataUrl }).select("id").single();
      // Without a connection it still works for this visit.
      if (data) id = data.id;
      void useAccount.getState().refresh();
    }
    const made = { id, label, dataUrl };
    set((state) => ({ signatures: [made, ...state.signatures] }));
    return made;
  },
  async removeSignature(id) {
    if (!isLocal(id)) {
      const { error } = await (await cloud()).from("deceng_signatures").delete().eq("id", id);
      if (error) throw new Error("The signature wasn't deleted. Check your connection and try again.");
      void useAccount.getState().refresh();
    }
    set((state) => ({ signatures: state.signatures.filter((item) => item.id !== id) }));
  },
  async addWatermark(mark) {
    let id = local();
    if (signedIn()) {
      const { data } = await (await cloud()).from("deceng_watermarks").insert({ label: mark.label, watermark_text: mark.text, opacity: mark.opacity, color_hex: mark.color }).select("id").single();
      if (data) id = data.id;
      void useAccount.getState().refresh();
    }
    set((state) => ({ watermarks: [{ ...mark, id }, ...state.watermarks] }));
  },
  async removeWatermark(id) {
    if (!isLocal(id)) {
      const { error } = await (await cloud()).from("deceng_watermarks").delete().eq("id", id);
      if (error) throw new Error("The template wasn't deleted. Check your connection and try again.");
      void useAccount.getState().refresh();
    }
    set((state) => ({ watermarks: state.watermarks.filter((item) => item.id !== id) }));
  },
}));

// What belongs to an account leaves the screen with it.
useAccount.subscribe((now, before) => {
  if (before.status === "signed-in" && now.status === "guest") usePresets.setState({ signatures: [], watermarks: [], loaded: false });
});
