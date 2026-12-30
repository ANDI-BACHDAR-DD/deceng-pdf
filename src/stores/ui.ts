"use client";

import { create } from "zustand";

/** Chrome, Edge and Samsung Internet hand this over when the app can be installed. */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface UiState {
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  installPrompt: InstallPromptEvent | null;
  setInstallPrompt: (event: InstallPromptEvent | null) => void;
  offlineReady: boolean;
  setOfflineReady: (ready: boolean) => void;
}

export const useUi = create<UiState>((set) => ({
  commandOpen: false,
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  installPrompt: null,
  setInstallPrompt: (installPrompt) => set({ installPrompt }),
  offlineReady: false,
  setOfflineReady: (offlineReady) => set({ offlineReady }),
}));
