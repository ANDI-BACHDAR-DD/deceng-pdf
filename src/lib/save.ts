"use client";

import { saveAs } from "file-saver";

export function save(blob: Blob, name: string): void {
  saveAs(blob, name);
}

/** Phones can hand a file to WhatsApp, Mail or Files. It goes from the browser to that app, not through a server. */
export function canShare(blob: Blob, name: string): boolean {
  return typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([blob], name, { type: blob.type })] });
}

export async function share(blob: Blob, name: string): Promise<void> {
  try {
    await navigator.share({ files: [new File([blob], name, { type: blob.type })] });
  } catch {
    // Closing the share sheet ends here as well, and that is not a problem.
  }
}

/** A name that every system accepts, without an ending. */
export function safeName(name: string, fallback: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 120);
  return cleaned || fallback;
}

export function baseName(name: string): string {
  return safeName(name.replace(/\.[^.]{1,5}$/, ""), "document");
}

/** Today in the time zone of the user, as 2026-12-31. */
export function today(): string {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}
