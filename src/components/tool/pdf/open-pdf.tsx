"use client";

import { motion } from "framer-motion";
import { FolderOpen, LockKeyhole } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Vignette } from "@/components/hub/vignettes";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { openPdf } from "@/lib/pdf/document";
import type { ToolSlug } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { useTray, type TrayFile } from "@/stores/tray";
import { EmptyTable } from "../tool-layout";

export type Opened = { status: "opening" } | { status: "ready"; pdf: PDFDocumentProxy } | { status: "locked"; wrong: boolean } | { status: "damaged" };

export function useDocument(file: File | undefined, password: string | undefined): Opened {
  const [opened, setOpened] = useState<Opened>({ status: "opening" });
  useEffect(() => {
    if (!file) return;
    let current = true;
    let pdf: PDFDocumentProxy | null = null;
    setOpened({ status: "opening" });
    void openPdf(file, password).then((result) => {
      if (result.ok) {
        pdf = result.pdf;
        if (current) setOpened({ status: "ready", pdf });
        else void pdf.loadingTask.destroy();
      } else if (current) {
        setOpened(result.reason === "damaged" ? { status: "damaged" } : { status: "locked", wrong: result.reason === "wrong-password" });
      }
    }, () => current && setOpened({ status: "damaged" }));
    return () => {
      current = false;
      void pdf?.loadingTask.destroy();
    };
  }, [file, password]);
  return opened;
}

function Unlock({ wrong, onPassword }: { wrong: boolean; onPassword: (password: string) => void }) {
  return (
    <form
      className="mx-auto mt-16 max-w-[340px] rounded-[22px] border bg-raised p-6"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        onPassword(String(new FormData(event.currentTarget).get("password") ?? ""));
      }}
    >
      <LockKeyhole className="size-6 text-indigo-ink" strokeWidth={1.75} aria-hidden="true" />
      <p className="mt-3 text-lg font-semibold tracking-[-0.02em]">This PDF is locked</p>
      <p className="mt-1 mb-4 text-sm text-muted">The password stays on this device, like the file.</p>
      <Field label="Password" name="password" type="password" autoComplete="off" required />
      {wrong ? <p role="alert" className="mt-2 text-sm font-medium text-coral-ink">That password doesn&apos;t open it.</p> : null}
      <Button type="submit" variant="primary" className="mt-4 w-full">Open</Button>
    </form>
  );
}

/** What stands in place of the pages while there are none to show. */
export function PdfState({ opened, onPassword }: { opened: Opened; onPassword: (password: string) => void }) {
  if (opened.status === "opening") return <p role="status" className="mt-24 text-center text-sm text-muted">Opening the PDF…</p>;
  if (opened.status === "damaged") return <p role="alert" className="mx-auto mt-24 max-w-[38ch] text-center text-sm text-muted">This PDF is damaged and can&apos;t be opened. Try to get a new copy of it.</p>;
  return opened.status === "locked" ? <Unlock wrong={opened.wrong} onPassword={onPassword} /> : null;
}

export function PdfHeading({ entry }: { entry: TrayFile }) {
  return (
    <div className="mb-5 flex items-center justify-between gap-3">
      <p className="min-w-0 truncate text-sm font-semibold" title={entry.file.name}>{entry.file.name}</p>
      <FilePicker kinds={["pdf"]}>{(open) => <Button size="sm" onClick={open}><FolderOpen /> Open another</Button>}</FilePicker>
    </div>
  );
}

export function PdfSelect({ entry, others, onPick }: { entry: TrayFile; others: readonly TrayFile[]; onPick: (id: string) => void }) {
  const id = useId();
  if (others.length < 2) return null;
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[13px] font-medium text-muted">PDF</label>
      <select id={id} value={entry.id} onChange={(event) => onPick(event.target.value)} className="h-12 w-full truncate rounded-[14px] border border-line-strong bg-canvas px-3 text-base sm:text-[15px]">
        {others.map((other) => <option key={other.id} value={other.id}>{other.file.name}</option>)}
      </select>
    </div>
  );
}

/** Asks for a PDF when the tray has none, and otherwise shows the one that was added or picked last. */
export function PdfChooser({ slug, children }: { slug: ToolSlug; children: (entry: TrayFile, others: readonly TrayFile[], pick: (id: string) => void) => ReactNode }) {
  const files = useTray((state) => state.files);
  const dragging = useTray((state) => state.dragging);
  const pdfs = useMemo(() => files.filter((entry) => entry.kind === "pdf"), [files]);
  const [picked, setPicked] = useState<string | null>(null);
  const known = useRef(new Set<string>());

  useEffect(() => {
    const fresh = pdfs.filter((entry) => !known.current.has(entry.id));
    fresh.forEach((entry) => known.current.add(entry.id));
    const last = fresh.at(-1);
    if (last) setPicked(last.id);
  }, [pdfs]);

  const entry = pdfs.find((candidate) => candidate.id === picked) ?? pdfs[0];
  if (entry) return children(entry, pdfs, setPicked);
  return (
    <div className={cn("mat mt-7 rounded-[28px] border p-6 transition-colors md:mt-9", dragging && "border-coral")}>
      <EmptyTable picture={<motion.div initial="rest" animate={dragging ? "active" : "rest"} className="size-full"><Vignette slug={slug} /></motion.div>} title={dragging ? "Let go to open the PDF" : "Open a PDF"}>
        <FilePicker kinds={["pdf"]}>{(open) => <Button variant="primary" size="lg" onClick={open}><FolderOpen strokeWidth={2} /> Choose PDF</Button>}</FilePicker>
      </EmptyTable>
    </div>
  );
}
