"use client";

import { motion } from "framer-motion";
import { Info } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useMemo, useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { SliderField } from "@/components/ui/slider";
import { SwitchField } from "@/components/ui/switch";
import type { Level, PdfFacts } from "@/lib/compress/compress";
import type { PageResize } from "@/lib/compress/resize";
import { inspect, runPlan, type Outcome, type Plan, type Step } from "@/lib/compress/run";
import { formatBytes, plural, savedPercent } from "@/lib/format";
import { hasText, openPdf } from "@/lib/pdf/document";
import { baseName, safeName, save } from "@/lib/save";
import { cn, SPRING } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useTray, type TrayFile } from "@/stores/tray";
import { ExportPanel, type ExportState } from "../export-panel";
import { FileName } from "../file-name";
import { PdfChooser, PdfHeading, PdfSelect, PdfState, useDocument } from "../pdf/open-pdf";
import { ToolLayout } from "../tool-layout";
import { Compare } from "./compare";

type Goal = "500" | "1000" | "2000" | "custom";
type Preset = "extreme" | "balanced" | "clear";
const PRESETS: Record<Preset, Level> = { extreme: { dpi: 72, quality: 0.45 }, balanced: { dpi: 120, quality: 0.68 }, clear: { dpi: 180, quality: 0.85 } };

/** Sizes on a scale where halving is one step, so that 8 MB and 600 KB can share one bar. */
function share(bytes: number, original: number): number {
  const floor = Math.min(original / 64, 50_000);
  return Math.min(1, Math.max(0.03, Math.log(bytes / floor) / Math.log(original / floor)));
}

function Gauge({ original, outcome, goal, busy }: { original: number; outcome: Outcome | null; goal: number | null; busy: boolean }) {
  const saved = outcome ? savedPercent(original, outcome.blob.size) : 0;
  const over = outcome !== null && !outcome.reached;
  return (
    <div className="mb-5 rounded-[20px] border bg-raised p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={cn("font-mono text-lg tabular-nums sm:text-xl", outcome && "text-faint")}>{formatBytes(original)}</span>
        <span aria-hidden="true" className="text-faint">→</span>
        <span className={cn("font-mono text-[26px] leading-none font-semibold tracking-[-0.03em] tabular-nums transition-opacity sm:text-[32px]", busy && "opacity-40")}>{outcome ? formatBytes(outcome.blob.size) : "…"}</span>
        {saved > 0 ? <motion.span key={saved} initial={{ scale: 0.8 }} animate={{ scale: 1 }} transition={SPRING} className="ml-auto rounded-full bg-emerald/15 px-3 py-1 font-mono text-[13px] font-semibold text-emerald-ink tabular-nums">−{saved}%</motion.span> : null}
      </div>
      <div className="relative mt-4 h-3 rounded-full bg-raised-2">
        <motion.div initial={false} animate={{ width: `${(outcome ? share(outcome.blob.size, original) : 1) * 100}%` }} transition={SPRING} className={cn("h-full rounded-full transition-colors", outcome && !over && saved > 0 ? "bg-emerald" : "bg-coral")} />
        {goal !== null && goal < original ? <span aria-hidden="true" className="absolute -top-1.5 -bottom-1.5 w-0.5 rounded-full bg-ink" style={{ left: `${share(goal, original) * 100}%` }} /> : null}
      </div>
    </div>
  );
}

function describe(outcome: Outcome, pages: number, limit: string, text: boolean): string {
  if (!outcome.reached) {
    return outcome.method === "pages"
      ? `This PDF can't get under ${limit} and stay readable. This is the smallest version. Split it, or send fewer pages.`
      : `The text and drawings alone are larger than ${limit}. Allow pages as pictures to go further.`;
  }
  switch (outcome.method) {
    case "unchanged":
      return "This PDF is already as small as it gets. You would save the original.";
    case "packed":
      return "Only hidden leftovers were removed. Nothing you see has changed.";
    case "images":
      return `${plural(outcome.pictures, "picture")} now at up to ${outcome.level!.dpi} DPI. ${text ? "Text stays sharp and selectable." : "This is a scan, so zoom in and check the small print."}`;
    case "pages":
      return `${plural(pages, "page")} turned into pictures at ${outcome.level!.dpi} DPI. ${text ? "Their text can no longer be selected or searched." : "Zoom in and check the small print."}`;
  }
}

function Compressor({ entry, others, onPick }: { entry: TrayFile; others: readonly TrayFile[]; onPick: (id: string) => void }) {
  const { file } = entry;
  const [password, setPassword] = useState<string>();
  const opened = useDocument(file, password);
  const pdf = opened.status === "ready" ? opened.pdf : null;
  const dragging = useTray((state) => state.dragging);
  const log = useAccount((state) => state.log);

  const [mode, setMode] = useState<"size" | "level">("size");
  const [goal, setGoal] = useState<Goal>("1000");
  const [custom, setCustom] = useState("300");
  const [level, setLevel] = useState<Level>(PRESETS.balanced);
  const [settled, setSettled] = useState<Level>(PRESETS.balanced);
  const [allow, setAllow] = useState(true);
  const [always, setAlways] = useState(false);
  const [resize, setResize] = useState<PageResize>("keep");
  const [name, setName] = useState(`${baseName(file.name)} compressed`);

  const [facts, setFacts] = useState<PdfFacts | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [after, setAfter] = useState<PDFDocumentProxy | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [text, setText] = useState(true);
  const [saved, setSaved] = useState<ExportState>({ status: "idle" });

  const kilobytes = goal === "custom" ? Number(custom) : Number(goal);
  const valid = mode === "level" || (Number.isFinite(kilobytes) && kilobytes >= 20 && kilobytes <= 100_000);
  const limit = kilobytes >= 1000 ? `${kilobytes / 1000} MB` : `${kilobytes} KB`;

  // Portals count a kilobyte as 1,000 or as 1,024 bytes. What fits the smaller count passes everywhere.
  const plan = useMemo<Plan | null>(() => {
    if (!valid) return null;
    return mode === "size" ? { aim: { kind: "size", bytes: kilobytes * 1000 }, resize, pictures: allow ? "if-needed" : "never" } : { aim: { kind: "level", level: settled }, resize, pictures: always ? "always" : "never" };
  }, [valid, mode, kilobytes, settled, resize, allow, always]);

  useEffect(() => {
    const control = new AbortController();
    inspect(file, control.signal).then(setFacts, () => !control.signal.aborted && setFacts({ pages: 0, encrypted: true, signed: false }));
    return () => control.abort();
  }, [file]);

  useEffect(() => {
    let current = true;
    if (pdf) hasText(pdf).then((found) => current && setText(found), () => undefined);
    return () => {
      current = false;
    };
  }, [pdf]);

  // Every change starts a new run, and ends the one before it.
  useEffect(() => {
    if (!pdf || !facts || !plan) return;
    const control = new AbortController();
    setSaved({ status: "idle" });
    setProblem(null);
    setStep({ label: "Getting ready", done: 0, total: 0 });
    const timer = setTimeout(() => {
      runPlan(file, pdf, facts, plan, control.signal, setStep).then(
        (result) => {
          setOutcome(result);
          setStep(null);
        },
        (error: unknown) => {
          if (control.signal.aborted) return;
          setStep(null);
          setOutcome(null);
          setProblem(error instanceof Error ? error.message : "This PDF can't be compressed.");
        },
      );
    }, 250);
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [file, pdf, facts, plan]);

  useEffect(() => {
    if (!outcome) return setAfter(null);
    let current = true;
    let made: PDFDocumentProxy | null = null;
    void openPdf(outcome.blob, password).then((result) => {
      if (!result.ok) return;
      made = result.pdf;
      if (current) setAfter(made);
      else void made.loadingTask.destroy();
    });
    return () => {
      current = false;
      // The next picture is drawn before this one goes.
      setTimeout(() => void made?.loadingTask.destroy(), 1500);
    };
  }, [outcome, password]);

  function keep() {
    if (!outcome) return;
    const fileName = `${safeName(name, "document")}.pdf`;
    save(outcome.blob, fileName);
    setSaved({ status: "done", blob: outcome.blob, name: fileName, detail: plural(pdf?.numPages ?? 1, "page") });
    void log("COMPRESS_PDF", 1, file.size, outcome.blob.size);
  }

  const preset = (Object.keys(PRESETS) as Preset[]).find((key) => PRESETS[key].dpi === level.dpi && PRESETS[key].quality === level.quality) ?? null;
  const state: ExportState = step ? { status: "working", done: step.done, total: step.total, label: step.label } : problem ? { status: "failed", message: problem } : saved;
  const locked = facts?.encrypted === true && opened.status === "ready";

  return (
    <ToolLayout
      dragging={dragging}
      settings={
        <>
          <PdfSelect entry={entry} others={others} onPick={onPick} />
          <Segmented label="Aim for" value={mode} onChange={setMode} options={[{ value: "size", label: "File size" }, { value: "level", label: "Quality" }]} />
          {mode === "size" ? (
            <div>
              <Segmented label="Stay under" columns={4} value={goal} onChange={setGoal} options={[{ value: "500", label: "500 KB" }, { value: "1000", label: "1 MB" }, { value: "2000", label: "2 MB" }, { value: "custom", label: "Other" }]} />
              {goal === "custom" ? (
                <label className="mt-2 flex h-12 items-center rounded-[14px] border border-line-strong bg-canvas px-3.5 focus-within:border-indigo">
                  <span className="sr-only">Largest size in kilobytes</span>
                  <input inputMode="numeric" value={custom} onChange={(event) => setCustom(event.target.value.replace(/\D/g, "").slice(0, 6))} className="h-full min-w-0 flex-1 bg-transparent font-mono text-base outline-none sm:text-[15px]" />
                  <span className="font-mono text-[13px] text-faint">KB</span>
                </label>
              ) : null}
              <p className={cn("mt-2 text-xs leading-relaxed", valid ? "text-faint" : "font-medium text-coral-ink")}>{valid ? "Fits both ways in which upload portals count." : "Enter a size from 20 to 100000 KB."}</p>
            </div>
          ) : (
            <>
              <Segmented label="Preset" value={preset} onChange={(next) => { setLevel(PRESETS[next]); setSettled(PRESETS[next]); }} options={[{ value: "extreme", label: "Extreme" }, { value: "balanced", label: "Balanced" }, { value: "clear", label: "High clarity" }]} />
              <SliderField label="Resolution" value={level.dpi} min={50} max={300} step={5} format={(value) => `${value} DPI`} onChange={(dpi) => setLevel({ ...level, dpi })} onCommit={(dpi) => setSettled({ ...level, dpi })} />
              <SliderField label="Picture quality" value={Math.round(level.quality * 100)} min={10} max={100} format={(value) => `${value}%`} onChange={(value) => setLevel({ ...level, quality: value / 100 })} onCommit={(value) => setSettled({ ...level, quality: value / 100 })} />
            </>
          )}
          {locked ? (
            <p className="flex gap-2.5 text-xs leading-relaxed text-muted"><Info className="mt-px size-4 shrink-0" aria-hidden="true" />This PDF is protected, so its pages become pictures. The copy has no password.</p>
          ) : mode === "size" ? (
            <SwitchField label="Pages may become pictures" hint="Only if the size can't be reached otherwise. Text can then no longer be selected." checked={allow} onChange={setAllow} />
          ) : (
            <SwitchField label="Turn pages into pictures" hint="For PDFs that stay large. Text can then no longer be selected." checked={always} onChange={setAlways} />
          )}
          <Segmented label="Page size" columns={2} value={resize} onChange={setResize} options={[{ value: "keep", label: "Keep original" }, { value: "letter", label: "Letter" }, { value: "a4-portrait", label: "A4 portrait" }, { value: "a4-landscape", label: "A4 landscape" }]} />
          <FileName value={name} onChange={setName} ending=".pdf" />
          {facts?.signed ? <p className="flex gap-2.5 text-xs leading-relaxed text-muted"><Info className="mt-px size-4 shrink-0" aria-hidden="true" />This PDF carries a digital signature. It won&apos;t be valid in the copy, so keep the original.</p> : null}
        </>
      }
      action={<ExportPanel action={outcome ? `Save PDF, ${formatBytes(outcome.blob.size)}` : "Save PDF"} state={state} disabled={!outcome || !valid} onRun={keep} />}
    >
      <PdfHeading entry={entry} />
      <PdfState opened={opened} onPassword={setPassword} />
      {pdf ? (
        <>
          <Gauge original={file.size} outcome={outcome} goal={mode === "size" && valid ? kilobytes * 1000 : null} busy={step !== null} />
          <Compare before={pdf} after={after} busy={step !== null} />
          <p role="status" className={cn("mx-auto mt-3 min-h-10 max-w-[56ch] text-center text-[13.5px] leading-relaxed text-balance", outcome && !outcome.reached ? "font-medium text-coral-ink" : "text-muted")}>{outcome && !step ? describe(outcome, pdf.numPages, limit, text) : ""}</p>
        </>
      ) : null}
    </ToolLayout>
  );
}

export default function CompressTool() {
  return <PdfChooser slug="compress">{(entry, others, pick) => <Compressor key={entry.id} entry={entry} others={others} onPick={pick} />}</PdfChooser>;
}
