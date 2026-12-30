"use client";

import { motion } from "framer-motion";
import { FolderOpen, LoaderCircle } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Vignette } from "@/components/hub/vignettes";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { plural } from "@/lib/format";
import { release } from "@/lib/image/canvas";
import { drawPage, openPdf } from "@/lib/pdf/document";
import { baseName, safeName, save } from "@/lib/save";
import { SheetSession } from "@/lib/sheet/client";
import { guessHeader, linesAbove, type NumberStyle, type SheetHead } from "@/lib/sheet/table";
import type { SheetOptions, SheetPaper, SheetTheme } from "@/lib/sheet/to-pdf";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useTray, type TrayFile } from "@/stores/tray";
import { ExportPanel, type ExportState } from "../export-panel";
import { FileName } from "../file-name";
import { EmptyTable, ToolLayout } from "../tool-layout";

const PREVIEW_ROWS = 140;
const PREVIEW_PAGES = 6;

/** The first pages, drawn from the same PDF that would be saved. */
function Pages({ pdf, busy }: { pdf: PDFDocumentProxy | null; busy: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = holder.current;
    if (!pdf || !element) return;
    let current = true;
    const made: HTMLCanvasElement[] = [];
    void (async () => {
      const width = element.clientWidth;
      const dots = Math.min(2, window.devicePixelRatio || 1);
      for (let number = 1; number <= Math.min(PREVIEW_PAGES, pdf.numPages); number += 1) {
        const page = await pdf.getPage(number);
        const size = page.getViewport({ scale: 1 });
        const shown = Math.min(width, size.width > size.height ? 980 : 640);
        const canvas = await drawPage(page, (shown * dots) / size.width);
        if (!current) return release(canvas);
        canvas.className = "mx-auto block rounded-[4px] bg-white shadow-paper";
        canvas.style.width = `${shown}px`;
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `Page ${number} of the PDF`);
        made.push(canvas);
        // The old pages stay in view until the first new one is ready.
        if (number === 1) element.replaceChildren(canvas);
        else element.append(canvas);
      }
    })().catch(() => undefined);
    return () => {
      current = false;
      setTimeout(() => made.forEach((canvas) => !canvas.isConnected && release(canvas)), 2000);
    };
  }, [pdf]);
  return (
    <div className="relative">
      <div ref={holder} className={cn("min-h-[360px] space-y-6 transition-opacity", busy && "opacity-50")} />
      {busy || !pdf ? <LoaderCircle className="absolute top-32 left-1/2 -ml-3 size-6 animate-spin text-muted" /> : null}
    </div>
  );
}

function DataView({ table, header }: { table: SheetHead; header: number }) {
  return (
    <div className="max-h-[66dvh] overflow-auto rounded-2xl border bg-raised">
      <table className="w-full border-collapse text-[13px]">
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index} className={cn("border-b last:border-0", index === header && "sticky top-0 bg-raised-2 font-semibold", index < header && "text-faint")}>
              <td className="sticky left-0 bg-inherit px-3 py-2 text-right font-mono text-[11px] text-faint select-none">{index + 1}</td>
              {row.map((cell, column) => <td key={column} colSpan={cell.span} className={cn("max-w-[320px] truncate px-3 py-2 whitespace-nowrap", cell.number && "text-right tabular-nums")}>{cell.text}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {table.total > table.rows.length ? <p className="sticky left-0 border-t px-4 py-3 text-[13px] text-muted">And {(table.total - table.rows.length).toLocaleString("en-US")} more rows, which will be in the PDF.</p> : null}
    </div>
  );
}

function Select({ label, value, onChange, children, disabled }: { label: string; value: string; onChange: (value: string) => void; children: React.ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[13px] font-medium text-muted">{label}</label>
      <select id={id} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="h-12 w-full truncate rounded-[14px] border border-line-strong bg-canvas px-3 text-base sm:text-[15px]">{children}</select>
    </div>
  );
}

function Converter({ entry, others, onPick }: { entry: TrayFile; others: readonly TrayFile[]; onPick: (id: string) => void }) {
  const { file } = entry;
  const dragging = useTray((state) => state.dragging);
  const log = useAccount((state) => state.log);
  const [session, setSession] = useState<SheetSession | null>(null);
  const [tables, setTables] = useState<SheetHead[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [numbers, setNumbers] = useState<NumberStyle>(() => (navigator.language.toLowerCase().startsWith("id") ? "comma" : "point"));
  const csv = /\.csv$/i.test(file.name);

  const [sheet, setSheet] = useState("0");
  /** Header rows that somebody has chosen, by sheet. All others are guessed. */
  const [headers, setHeaders] = useState<Record<number, number>>({});
  const [orientation, setOrientation] = useState<"landscape" | "portrait">("landscape");
  const [paper, setPaper] = useState<SheetPaper>("a4");
  const [theme, setTheme] = useState<SheetTheme>("academic");
  const [wide, setWide] = useState<"shrink" | "split">("shrink");
  /** Null until somebody writes one: then the first line of the sheet is the title, or the name of the file. */
  const [typedTitle, setTypedTitle] = useState<string | null>(null);
  const [name, setName] = useState(baseName(file.name));
  const [view, setView] = useState<"pages" | "data">("pages");

  const [preview, setPreview] = useState<PDFDocumentProxy | null>(null);
  const [busy, setBusy] = useState(true);
  const [state, setState] = useState<ExportState>({ status: "idle" });

  useEffect(() => {
    const made = new SheetSession();
    setSession(made);
    return () => made.close();
  }, []);

  useEffect(() => {
    if (!session) return;
    let current = true;
    session.read(file, numbers).then(
      (result) => current && setTables(result),
      (problem: unknown) => current && setFailed(problem instanceof Error ? problem.message : "This file can't be read."),
    );
    return () => {
      current = false;
    };
  }, [session, file, numbers]);

  const headerOf = useMemo(() => (index: number) => headers[index] ?? (tables?.[index] ? guessHeader(tables[index]) : -1), [headers, tables]);
  const title = typedTitle ?? (sheet !== "all" && tables ? linesAbove(tables[Number(sheet)]?.rows ?? [], headerOf(Number(sheet)))[0] : undefined) ?? baseName(file.name).replace(/_+/g, " ");
  const [settledTitle, setSettledTitle] = useState<string | null>(null);
  useEffect(() => {
    if (!tables) return;
    const timer = setTimeout(() => setSettledTitle(title), settledTitle === null ? 0 : 400);
    return () => clearTimeout(timer);
  }, [title, tables, settledTitle]);
  const parts = useMemo(() => (tables ? (sheet === "all" ? tables.map((_, index) => index) : [Number(sheet)]).map((index) => ({ index, header: headerOf(index) })) : []), [tables, sheet, headerOf]);
  const options = useMemo<SheetOptions>(() => ({ paper, orientation, theme, wide, title: settledTitle ?? "" }), [paper, orientation, theme, wide, settledTitle]);

  useEffect(() => {
    if (!session || parts.length === 0 || settledTitle === null) return;
    let current = true;
    let pdf: PDFDocumentProxy | null = null;
    setBusy(true);
    setState((old) => (old.status === "working" ? old : { status: "idle" }));
    session.build(parts.slice(0, 3), options, PREVIEW_ROWS).then(
      async (bytes) => {
        if (!current) return;
        const result = await openPdf(new Blob([bytes]));
        if (!result.ok) return;
        pdf = result.pdf;
        if (!current) return void pdf.loadingTask.destroy();
        setPreview(pdf);
        setBusy(false);
      },
      (problem: unknown) => {
        if (!current) return;
        setBusy(false);
        setState({ status: "failed", message: problem instanceof Error ? problem.message : "The preview wasn't made." });
      },
    );
    return () => {
      current = false;
      setTimeout(() => void pdf?.loadingTask.destroy(), 1500);
    };
  }, [session, parts, options, settledTitle]);

  async function run() {
    if (!session) return;
    setState({ status: "working", done: 0, total: 0, label: "Setting the table" });
    try {
      const bytes = await session.build(parts, { ...options, title }, null);
      const blob = new Blob([bytes], { type: "application/pdf" });
      const opened = await openPdf(blob);
      const pages = opened.ok ? opened.pdf.numPages : 1;
      if (opened.ok) void opened.pdf.loadingTask.destroy();
      const fileName = `${safeName(name, "Table")}.pdf`;
      save(blob, fileName);
      setState({ status: "done", blob, name: fileName, detail: plural(pages, "page") });
      void log("EXCEL_TO_PDF", 1, file.size, blob.size);
    } catch (problem) {
      setState({ status: "failed", message: problem instanceof Error ? problem.message : "The PDF wasn't made. Try again." });
    }
  }

  const shown = tables?.[sheet === "all" ? 0 : Number(sheet)];
  const shownIndex = sheet === "all" ? 0 : Number(sheet);
  const dropped = tables?.filter((_, index) => parts.some((part) => part.index === index)).reduce((sum, table) => sum + table.dropped, 0) ?? 0;

  return (
    <ToolLayout
      dragging={dragging}
      empty={failed !== null}
      settings={
        <>
          {others.length > 1 ? <Select label="File" value={entry.id} onChange={onPick}>{others.map((other) => <option key={other.id} value={other.id}>{other.file.name}</option>)}</Select> : null}
          {tables && tables.length > 1 ? (
            <Select label="Sheet" value={sheet} onChange={setSheet}>
              {tables.map((table, index) => <option key={index} value={index}>{table.name}</option>)}
              <option value="all">All {tables.length} sheets</option>
            </Select>
          ) : null}
          <Field label="Title" value={title} maxLength={200} onChange={(event) => setTypedTitle(event.target.value)} placeholder="No title" />
          {sheet !== "all" && shown ? (
            <Select label="Names of the columns" value={String(headerOf(shownIndex))} onChange={(value) => setHeaders({ ...headers, [shownIndex]: Number(value) })}>
              <option value="-1">No such row</option>
              {shown.rows.slice(0, 15).map((row, index) => <option key={index} value={index}>{`Row ${index + 1}: ${row.map((cell) => cell.text).filter(Boolean).slice(0, 4).join(", ").slice(0, 60)}`}</option>)}
            </Select>
          ) : null}
          <Segmented label="Style" value={theme} onChange={setTheme} options={[{ value: "academic", label: "Academic" }, { value: "slate", label: "Striped" }, { value: "grid", label: "Grid" }]} />
          <Segmented label="Orientation" value={orientation} onChange={setOrientation} options={[{ value: "landscape", label: "Landscape" }, { value: "portrait", label: "Portrait" }]} />
          <Segmented label="Paper" value={paper} onChange={setPaper} options={[{ value: "a4", label: "A4" }, { value: "f4", label: "F4" }, { value: "legal", label: "Legal" }, { value: "a3", label: "A3" }]} />
          {csv ? null : <Segmented label="Numbers" value={numbers} onChange={setNumbers} options={[{ value: "point", label: "1,234.50" }, { value: "comma", label: "1.234,50" }]} />}
          <Segmented label="If it is too wide" value={wide} onChange={setWide} options={[{ value: "shrink", label: "Shrink to fit" }, { value: "split", label: "Split over pages" }]} />
          <FileName value={name} onChange={setName} ending=".pdf" />
        </>
      }
      action={<ExportPanel action="Save PDF" state={state} disabled={!tables || failed !== null} onRun={() => void run()} />}
    >
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <p className="mr-auto min-w-0 truncate text-sm font-semibold" title={file.name}>{file.name}</p>
        <div role="group" aria-label="View" className="grid grid-cols-2 rounded-xl bg-raised-2 p-1">
          {(["pages", "data"] as const).map((option) => <button key={option} type="button" aria-pressed={view === option} onClick={() => setView(option)} className={cn("h-8 rounded-[9px] px-4 text-[13px] font-semibold transition-colors", view === option ? "bg-raised text-ink" : "text-muted hover:text-ink")}>{option === "pages" ? "Pages" : "Data"}</button>)}
        </div>
        <FilePicker kinds={["sheet"]}>{(open) => <Button size="sm" onClick={open}><FolderOpen /> Open another</Button>}</FilePicker>
      </div>
      {failed ? <p role="alert" className="mx-auto mt-24 max-w-[42ch] text-center text-sm text-muted">{failed}</p> : (
        <>
          {view === "pages" ? (
            <>
              <Pages pdf={preview} busy={busy} />
              {preview && !busy && shown && (preview.numPages > PREVIEW_PAGES || shown.total > PREVIEW_ROWS || parts.length > 3) ? <p className="mt-5 text-center text-[13px] text-muted">These are the first pages. The PDF will hold everything.</p> : null}
            </>
          ) : null}
          {view === "data" && shown ? <DataView table={shown} header={headerOf(shownIndex)} /> : null}
          {dropped > 0 ? <p role="alert" className="mt-4 text-center text-[13px] font-medium text-coral-ink">{dropped.toLocaleString("en-US")} rows are beyond the limit of 50,000 and will be missing.</p> : null}
        </>
      )}
    </ToolLayout>
  );
}

export default function SheetTool() {
  const files = useTray((state) => state.files);
  const dragging = useTray((state) => state.dragging);
  const sheets = useMemo(() => files.filter((entry) => entry.kind === "sheet"), [files]);
  const [picked, setPicked] = useState<string | null>(null);
  const known = useRef(new Set<string>());
  useEffect(() => {
    const fresh = sheets.filter((entry) => !known.current.has(entry.id));
    fresh.forEach((entry) => known.current.add(entry.id));
    const last = fresh.at(-1);
    if (last) setPicked(last.id);
  }, [sheets]);

  const entry = sheets.find((candidate) => candidate.id === picked) ?? sheets[0];
  if (entry) return <Converter key={entry.id} entry={entry} others={sheets} onPick={setPicked} />;
  return (
    <div className={cn("mat mt-7 rounded-[28px] border p-6 transition-colors md:mt-9", dragging && "border-coral")}>
      <EmptyTable picture={<motion.div initial="rest" animate={dragging ? "active" : "rest"} className="size-full"><Vignette slug="spreadsheet-to-pdf" /></motion.div>} title={dragging ? "Let go to open the table" : "Open an Excel or CSV file"}>
        <FilePicker kinds={["sheet"]}>{(open) => <Button variant="primary" size="lg" onClick={open}><FolderOpen strokeWidth={2} /> Choose file</Button>}</FilePicker>
      </EmptyTable>
    </div>
  );
}
