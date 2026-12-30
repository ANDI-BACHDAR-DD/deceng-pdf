"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useState } from "react";
import { isEncrypted, openPdf } from "@/lib/pdf/document";

export type Editable = { status: "opening" } | { status: "locked"; limited: boolean } | { status: "damaged" } | { status: "ready"; pdf: PDFDocumentProxy };

/** Opens a PDF for changing it. That takes more than showing it: nothing may be encrypted. */
export function useEditable(file: Blob): Editable {
  const [state, setState] = useState<Editable>({ status: "opening" });
  useEffect(() => {
    let current = true;
    let pdf: PDFDocumentProxy | null = null;
    setState({ status: "opening" });
    void (async () => {
      const opened = await openPdf(file);
      if (!opened.ok) return current && setState(opened.reason === "damaged" ? { status: "damaged" } : { status: "locked", limited: false });
      pdf = opened.pdf;
      const encrypted = await isEncrypted(pdf);
      if (!current) return void pdf.loadingTask.destroy();
      setState(encrypted ? { status: "locked", limited: true } : { status: "ready", pdf });
    })().catch(() => current && setState({ status: "damaged" }));
    return () => {
      current = false;
      void pdf?.loadingTask.destroy();
    };
  }, [file]);
  return state;
}
