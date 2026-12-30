"use client";

import { useEffect } from "react";
import { installUploadGuard } from "@/lib/upload-guard";
import { useAccount } from "@/stores/account";
import { useTray } from "@/stores/tray";
import { useUi, type InstallPromptEvent } from "@/stores/ui";

// Before anything on the page can send a request.
if (typeof window !== "undefined") installUploadGuard(window);

const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

/** Things that run once for the whole app: file drops anywhere on the window, the service worker, installing, the session. */
export function Runtime() {
  useEffect(() => {
    let depth = 0;
    const { add, setDragging } = useTray.getState();
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth += 1;
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (event: DragEvent) => {
      if (carriesFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      if (event.dataTransfer) void add([...event.dataTransfer.files]);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);

  useEffect(() => {
    const { setInstallPrompt, setOfflineReady } = useUi.getState();
    const offer = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const installed = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", installed);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
      void navigator.serviceWorker.ready.then(() => setOfflineReady(true));
    }
    void useAccount.getState().boot();
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  return null;
}
