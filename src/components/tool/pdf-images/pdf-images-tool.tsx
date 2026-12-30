"use client";

import { motion } from "framer-motion";
import { Check, Download, FolderOpen, LoaderCircle, LockKeyhole } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Vignette } from "@/components/hub/vignettes";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { plural } from "@/lib/format";
import { release } from "@/lib/image/canvas";
import { withDpi } from "@/lib/image/metadata";
import { formatPageRange, parsePageRange } from "@/lib/page-range";
import { drawPage, openPdf, pageToImage } from "@/lib/pdf/document";
import { baseName, save } from "@/lib/save";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useTray, type TrayFile } from "@/stores/tray";
import { ExportPanel, type ExportState } from "../export-panel";
import { EmptyTable, ToolLayout } from "../tool-layout";

type Format = "png" | "jpg";
type Opened = { status: "opening" } | { status: "ready"; pdf: PDFDocumentProxy } | { status: "locked"; wrong: boolean } | { status: "damaged" };

function useDocument(file: File | undefined, password: string | undefined): Opened {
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

/** Drawn when it comes into view, so that a book of 300 pages opens as fast as a letter. */
function PageThumb({ pdf, number, selected, onToggle, onSave, busy }: { pdf: PDFDocumentProxy; number: number; selected: boolean; onToggle: () => void; onSave: () => void; busy: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(210 / 297);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    let canvas: HTMLCanvasElement | null = null;
    let current = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      void (async () => {
        const page = await pdf.getPage(number);
        const size = page.getViewport({ scale: 1 });
        if (!current) return;
        setRatio(size.width / size.height);
        canvas = await drawPage(page, 340 / Math.max(size.width, size.height));
        if (!current) return release(canvas);
        canvas.className = "block size-full";
        element.replaceChildren(canvas);
        setDrawn(true);
      })().catch(() => undefined);
    }, { rootMargin: "300px" });
    observer.observe(element);
    return () => {
      current = false;
      observer.disconnect();
      if (canvas) release(canvas);
    };
  }, [pdf, number]);

  return (
    <li className="group relative">
      <button type="button" role="checkbox" aria-checked={selected} aria-label={`Page ${number}`} onClick={onToggle} className="block w-full rounded-xl">
        <span className="grid aspect-[210/297] place-items-center [container-type:size]">
          <span className={cn("relative block rounded-[4px] bg-white shadow-paper outline-offset-4 transition-[opacity,outline-color]", selected ? "outline-2 outline-coral" : "opacity-45 outline-2 outline-transparent")} style={{ aspectRatio: ratio, width: `min(100cqw, calc(100cqh * ${ratio}))` }}>
            <span ref={holder} className="block size-full overflow-hidden rounded-[4px]" />
            {drawn ? null : <LoaderCircle className="absolute top-1/2 left-1/2 -mt-2.5 -ml-2.5 size-5 animate-spin text-pencil/40" />}
            <span className={cn("absolute -top-2 -left-2 grid size-6 place-items-center rounded-full border-2", selected ? "border-coral bg-coral text-on-coral" : "border-pencil/40 bg-white")} aria-hidden="true">{selected ? <Check className="size-3.5" strokeWidth={3.5} /> : null}</span>
          </span>
        </span>
        <span className="mt-2.5 block text-center font-mono text-xs text-muted">{number}</span>
      </button>
      <button type="button" disabled={busy} onClick={onSave} aria-label={`Save page ${number} alone`} title="Save this page" className="absolute right-1 bottom-9 grid size-9 place-items-center rounded-full bg-[#12141d] text-white shadow-float transition-opacity disabled:opacity-30 hoverable:opacity-0 hoverable:group-focus-within:opacity-100 hoverable:group-hover:opacity-100"><Download className="size-4" /></button>
    </li>
  );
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

function Converter({ entry, others, onPick }: { entry: TrayFile; others: readonly TrayFile[]; onPick: (id: string) => void }) {
  const [password, setPassword] = useState<string>();
  const opened = useDocument(entry.file, password);
  const pdf = opened.status === "ready" ? opened.pdf : null;
  const total = pdf?.numPages ?? 0;
  const dragging = useTray((state) => state.dragging);
  const log = useAccount((state) => state.log);
  const [range, setRange] = useState("");
  const [format, setFormat] = useState<Format>("png");
  const [dpi, setDpi] = useState<"150" | "300">("150");
  const [state, setState] = useState<ExportState>({ status: "idle" });
  const cancelled = useRef(false);
  const id = useId();
  const parsed = useMemo(() => parsePageRange(range, total), [range, total]);
  const chosen = useMemo(() => new Set(parsed.ok ? parsed.pages : []), [parsed]);
  const base = baseName(entry.file.name);

  useEffect(() => setState((old) => (old.status === "working" ? old : { status: "idle" })), [range, format, dpi]);
  useEffect(() => () => {
    cancelled.current = true;
  }, []);

  function toggle(page: number) {
    const next = new Set(chosen);
    if (!next.delete(page)) next.add(page);
    // An empty field means all pages, so the last one can't be taken away.
    if (next.size > 0) setRange(next.size === total ? "" : formatPageRange(next));
  }

  async function run(pages: readonly number[]) {
    if (!pdf) return;
    cancelled.current = false;
    setState({ status: "working", done: 0, total: pages.length });
    try {
      const digits = String(total).length;
      const nameOf = (page: number) => `${base} ${String(page).padStart(digits, "0")}.${format}`;
      const { default: JsZip } = await import("jszip");
      const zip = new JsZip();
      let single: Blob | null = null;
      let lowest = Number(dpi);
      for (const [index, page] of pages.entries()) {
        const { blob, dpi: real } = await pageToImage(pdf, page, format, Number(dpi));
        if (cancelled.current) return setState({ status: "idle" });
        lowest = Math.min(lowest, real);
        const image = new Blob([withDpi(new Uint8Array(await blob.arrayBuffer()), real)], { type: blob.type });
        if (pages.length === 1) single = image;
        else zip.file(nameOf(page), image);
        setState({ status: "working", done: index + 1, total: pages.length });
      }
      // PNG and JPG are compressed already. Packing them again would take time and save nothing.
      const file = single ?? (await zip.generateAsync({ type: "blob", compression: "STORE", mimeType: "application/zip" }));
      const name = single ? nameOf(pages[0]!) : `${base} ${format}.zip`;
      save(file, name);
      const quality = lowest < Number(dpi) ? `large pages at ${lowest} DPI` : `${dpi} DPI`;
      setState({ status: "done", blob: file, name, detail: `${plural(pages.length, "page")} at ${quality}`.replace("at large", "with large") });
      void log("PDF_TO_IMAGES", 1, entry.file.size, file.size);
    } catch (problem) {
      setState({ status: "failed", message: problem instanceof Error ? problem.message : "The images weren't made. Try again." });
    }
  }

  return (
    <ToolLayout
      dragging={dragging}
      settings={
        <>
          {others.length > 1 ? (
            <div>
              <label htmlFor={`${id}-file`} className="mb-2 block text-[13px] font-medium text-muted">PDF</label>
              <select id={`${id}-file`} value={entry.id} onChange={(event) => onPick(event.target.value)} className="h-12 w-full truncate rounded-[14px] border border-line-strong bg-canvas px-3 text-base sm:text-[15px]">
                {others.map((other) => <option key={other.id} value={other.id}>{other.file.name}</option>)}
              </select>
            </div>
          ) : null}
          <div>
            <label htmlFor={`${id}-range`} className="mb-2 block text-[13px] font-medium text-muted">Pages</label>
            <input id={`${id}-range`} value={range} onChange={(event) => setRange(event.target.value)} placeholder={total > 0 ? `All ${total}, or a range such as 1-3, 5` : "All"} disabled={!pdf} aria-invalid={!parsed.ok} aria-describedby={`${id}-hint`} autoComplete="off" className="h-12 w-full rounded-[14px] border border-line-strong bg-canvas px-3.5 font-mono text-base outline-offset-0 placeholder:font-sans placeholder:text-faint focus:border-indigo sm:text-[14px]" />
            <p id={`${id}-hint`} role="status" className={cn("mt-1.5 text-xs", parsed.ok ? "text-faint" : "font-medium text-coral-ink")}>{!pdf ? "" : parsed.ok ? `${plural(chosen.size, "page")} chosen` : parsed.error}</p>
          </div>
          <Segmented label="Format" value={format} onChange={setFormat} options={[{ value: "png", label: "PNG" }, { value: "jpg", label: "JPG" }]} />
          <Segmented label="Resolution" value={dpi} onChange={setDpi} options={[{ value: "150", label: "150 DPI" }, { value: "300", label: "300 DPI" }]} />
        </>
      }
      action={<ExportPanel action={chosen.size > 1 ? `Save ${chosen.size} images as ZIP` : "Save image"} state={state} disabled={!pdf || !parsed.ok} onRun={() => parsed.ok && void run(parsed.pages)} onCancel={() => { cancelled.current = true; }} />}
    >
      <div className="mb-5 flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-semibold" title={entry.file.name}>{entry.file.name}</p>
        <FilePicker kinds={["pdf"]}>{(open) => <Button size="sm" onClick={open}><FolderOpen /> Open another</Button>}</FilePicker>
      </div>
      {opened.status === "opening" ? <p role="status" className="mt-24 text-center text-sm text-muted">Opening the PDF…</p> : null}
      {opened.status === "damaged" ? <p role="alert" className="mx-auto mt-24 max-w-[38ch] text-center text-sm text-muted">This PDF is damaged and can&apos;t be opened. Try to get a new copy of it.</p> : null}
      {opened.status === "locked" ? <Unlock wrong={opened.wrong} onPassword={setPassword} /> : null}
      {pdf ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-x-5 gap-y-5 pt-2 md:grid-cols-[repeat(auto-fill,minmax(146px,1fr))]">
          {Array.from({ length: total }, (_, index) => <PageThumb key={index} pdf={pdf} number={index + 1} selected={chosen.has(index + 1)} onToggle={() => toggle(index + 1)} onSave={() => void run([index + 1])} busy={state.status === "working"} />)}
        </ul>
      ) : null}
    </ToolLayout>
  );
}

export default function PdfImagesTool() {
  const files = useTray((state) => state.files);
  const dragging = useTray((state) => state.dragging);
  const pdfs = useMemo(() => files.filter((entry) => entry.kind === "pdf"), [files]);
  const [picked, setPicked] = useState<string | null>(null);
  const known = useRef(new Set<string>());

  // A PDF that was just added is the one somebody wants to see.
  useEffect(() => {
    const fresh = pdfs.filter((entry) => !known.current.has(entry.id));
    fresh.forEach((entry) => known.current.add(entry.id));
    const last = fresh.at(-1);
    if (last) setPicked(last.id);
  }, [pdfs]);

  const entry = pdfs.find((candidate) => candidate.id === picked) ?? pdfs[0];
  if (entry) return <Converter key={entry.id} entry={entry} others={pdfs} onPick={setPicked} />;
  return (
    <div className="mt-7 md:mt-9">
      <div className={cn("mat rounded-[28px] border p-6 transition-colors", dragging && "border-coral")}>
        <EmptyTable picture={<motion.div initial="rest" animate={dragging ? "active" : "rest"} className="size-full"><Vignette slug="pdf-to-images" /></motion.div>} title={dragging ? "Let go to open the PDF" : "Open a PDF"}>
          <FilePicker kinds={["pdf"]}>{(open) => <Button variant="primary" size="lg" onClick={open}><FolderOpen strokeWidth={2} /> Choose PDF</Button>}</FilePicker>
        </EmptyTable>
      </div>
    </div>
  );
}
