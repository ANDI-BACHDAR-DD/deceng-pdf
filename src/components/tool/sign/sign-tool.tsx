"use client";

import { Bookmark, Info, Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { SliderField } from "@/components/ui/slider";
import { SwitchField } from "@/components/ui/switch";
import { asPictures } from "@/lib/compress/run";
import { plural } from "@/lib/format";
import { openPdf } from "@/lib/pdf/document";
import { asPdf, bytesOf, edit } from "@/lib/pdf/edit";
import { missingLetters, type Placement, type Watermark } from "@/lib/pdf/stamp";
import { baseName, safeName, save } from "@/lib/save";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { usePresets, type SavedSignature } from "@/stores/presets";
import { useTray, type TrayFile } from "@/stores/tray";
import { ExportPanel, type ExportState } from "../export-panel";
import { FileName } from "../file-name";
import { LockedHint } from "../pdf/locked-hint";
import { PdfChooser, PdfHeading, PdfSelect } from "../pdf/open-pdf";
import { useEditable } from "../pdf/use-editable";
import { ToolLayout } from "../tool-layout";
import { loadMarkFont, PageStage, type Stamp } from "./page-stage";
import { SignaturePad } from "./signature-pad";

const COLORS = ["#F43F5E", "#1D4ED8", "#111318", "#6B7280"] as const;
const IDEAS = ["DOKUMEN PRIBADI - HANYA UNTUK VERIFIKASI", "UNTUK VERIFIKASI AKADEMIK", "DRAFT", "SALINAN"] as const;

function ratioOf(dataUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth / Math.max(1, image.naturalHeight));
    image.onerror = () => resolve(2.5);
    image.src = dataUrl;
  });
}

function Signer({ entry, others, onPick }: { entry: TrayFile; others: readonly TrayFile[]; onPick: (id: string) => void }) {
  const { file } = entry;
  const opened = useEditable(file);
  const pdf = opened.status === "ready" ? opened.pdf : null;
  const dragging = useTray((state) => state.dragging);
  const { status, log } = useAccount();
  const presets = usePresets();
  const { load } = presets;

  const [part, setPart] = useState<"signature" | "watermark">("signature");
  const [number, setNumber] = useState(1);
  const [stamps, setStamps] = useState<Stamp[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [pad, setPad] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [text, setText] = useState("");
  const [size, setSize] = useState(7);
  const [opacity, setOpacity] = useState(25);
  const [color, setColor] = useState<string>(COLORS[0]);
  const [tiled, setTiled] = useState(false);
  const [burn, setBurn] = useState(false);
  const [fontReady, setFontReady] = useState(false);
  const [name, setName] = useState(`${baseName(file.name)} signed`);
  const [state, setState] = useState<ExportState>({ status: "idle" });

  useEffect(() => void loadMarkFont().then(() => setFontReady(true), () => setNotice("The typeface for watermarks didn't load. Load the page again.")), []);
  useEffect(() => {
    if (status === "signed-in") load().catch((problem: unknown) => setNotice(problem instanceof Error ? problem.message : null));
  }, [status, load]);
  const watermark: Watermark | null = text.trim() ? { text: text.trim(), size: size / 100, opacity: opacity / 100, color, tiled } : null;
  const fingerprint = JSON.stringify([stamps, watermark, burn]);
  useEffect(() => setState((old) => (old.status === "working" ? old : { status: "idle" })), [fingerprint]);

  async function put(signature: Pick<SavedSignature, "dataUrl">) {
    const ratio = await ratioOf(signature.dataUrl);
    const id = crypto.randomUUID();
    // Lower right, where most letters are signed. The next ones step aside a little.
    const shift = (stamps.filter((stamp) => stamp.page === number).length % 5) * 0.03;
    setStamps((list) => [...list, { id, dataUrl: signature.dataUrl, page: number, x: 0.6 - shift, y: 0.76 - shift, width: 0.26, ratio }]);
    setActive(id);
  }

  async function run() {
    if (!pdf) return;
    setActive(null);
    setState({ status: "working", done: 0, total: 0, label: "Placing" });
    try {
      const urls = [...new Set(stamps.map((stamp) => stamp.dataUrl))];
      const pictures = await Promise.all(urls.map(async (url) => bytesOf(await (await fetch(url)).blob())));
      const places: Placement[] = [];
      for (const stamp of stamps) {
        const { width, height } = (await pdf.getPage(stamp.page)).getViewport({ scale: 1 });
        places.push({ picture: urls.indexOf(stamp.dataUrl), page: stamp.page - 1, x: stamp.x, y: stamp.y, width: stamp.width, height: (stamp.width * width) / stamp.ratio / height });
      }
      const font = await bytesOf(await (await fetch("/fonts/inter-mark.ttf")).blob());
      let bytes = await edit("stamp", { file: await bytesOf(file), pictures, places, watermark, font });
      if (burn) {
        const stamped = await openPdf(asPdf(bytes));
        if (!stamped.ok) throw new Error("The PDF wasn't made. Try again.");
        const flat = await asPictures(stamped.pdf, { aim: { kind: "level", level: { dpi: 170, quality: 0.8 } }, resize: "keep", pictures: "always" }, new AbortController().signal, (step) => setState({ status: "working", done: step.done, total: step.total, label: step.label }));
        void stamped.pdf.loadingTask.destroy();
        bytes = flat.bytes;
      }
      const blob = asPdf(bytes);
      const fileName = `${safeName(name, "document")}.pdf`;
      save(blob, fileName);
      setState({ status: "done", blob, name: fileName, detail: plural(pdf.numPages, "page") });
      void log("SIGN_WATERMARK_PDF", 1, file.size, blob.size);
    } catch (problem) {
      setState({ status: "failed", message: problem instanceof Error ? problem.message : "The PDF wasn't made. Try again." });
    }
  }

  const fail = (problem: unknown) => setNotice(problem instanceof Error ? problem.message : "That didn't work. Try again.");
  const missing = missingLetters(text);
  const known = presets.watermarks.some((mark) => mark.text === text.trim());

  return (
    <ToolLayout
      dragging={dragging}
      empty={!pdf}
      settings={
        <>
          <PdfSelect entry={entry} others={others} onPick={onPick} />
          <Segmented label="Add" value={part} onChange={setPart} options={[{ value: "signature", label: "Signature" }, { value: "watermark", label: "Watermark" }]} />
          {part === "signature" ? (
            <div>
              <ul className="grid grid-cols-2 gap-2.5">
                {presets.signatures.map((signature) => (
                  <li key={signature.id} className="group relative">
                    <button type="button" disabled={!pdf} onClick={() => void put(signature)} aria-label={`Place ${signature.label} on page ${number}`} className="grid h-[84px] w-full place-items-center rounded-xl bg-paper p-3 outline-offset-2 transition-[scale] active:scale-[0.97] hoverable:hover:outline-2 hoverable:hover:outline-coral">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={signature.dataUrl} alt="" draggable={false} className="max-h-[60px] max-w-full" />
                    </button>
                    <button type="button" aria-label={`Delete ${signature.label}`} onClick={() => void presets.removeSignature(signature.id).catch(fail)} className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-ink text-canvas shadow-float transition-opacity hoverable:opacity-0 hoverable:group-focus-within:opacity-100 hoverable:group-hover:opacity-100"><X className="size-3.5" /></button>
                  </li>
                ))}
                <li><button type="button" onClick={() => setPad(true)} className="flex h-[84px] w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong text-[13px] font-semibold text-muted transition-colors hover:border-coral hover:text-ink"><Plus className="size-5" />New signature</button></li>
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-faint">{presets.signatures.length > 0 ? "Tap one to put it on this page, then drag it into place." : status === "signed-in" ? "Your signatures are kept in your account." : "Signatures last until this tab closes. Sign in to keep them."}</p>
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="mark-text" className="mb-2 block text-[13px] font-medium text-muted">Text</label>
                <div className="flex gap-2">
                  <input id="mark-text" value={text} maxLength={160} onChange={(event) => setText(event.target.value)} placeholder="For verification only" autoComplete="off" className="h-12 min-w-0 flex-1 rounded-[14px] border border-line-strong bg-canvas px-3.5 text-base placeholder:text-faint focus:border-indigo sm:text-[15px]" />
                  <Button size="icon" className="size-12 rounded-[14px]" aria-label="Keep this watermark" title="Keep this watermark" disabled={!text.trim() || known} onClick={() => void presets.addWatermark({ label: text.trim().slice(0, 60), text: text.trim(), opacity: opacity / 100, color }).catch(fail)}><Bookmark /></Button>
                </div>
                {missing.length > 0 ? <p role="alert" className="mt-2 text-[13px] font-medium text-coral-ink">Watermarks can&apos;t show {missing.slice(0, 5).join(" ")}</p> : null}
                <ul className="mt-2.5 flex flex-wrap gap-1.5">
                  {presets.watermarks.map((mark) => (
                    <li key={mark.id} className="flex max-w-full items-center rounded-full border border-coral/50 pl-3 text-xs font-medium">
                      <button type="button" className="max-w-[200px] truncate py-1.5" onClick={() => { setText(mark.text); setOpacity(Math.round(mark.opacity * 100)); setColor(mark.color); }}>{mark.label}</button>
                      <button type="button" aria-label={`Delete ${mark.label}`} className="grid size-7 place-items-center text-faint hover:text-ink" onClick={() => void presets.removeWatermark(mark.id).catch(fail)}><Trash2 className="size-3.5" /></button>
                    </li>
                  ))}
                  {IDEAS.filter((idea) => !presets.watermarks.some((mark) => mark.text === idea)).map((idea) => <li key={idea} className="max-w-full"><button type="button" onClick={() => setText(idea)} className="max-w-[240px] truncate rounded-full border px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-ink">{idea}</button></li>)}
                </ul>
              </div>
              <Segmented label="Pattern" value={tiled ? "tiled" : "once"} onChange={(value) => { setTiled(value === "tiled"); setSize(value === "tiled" ? 3 : 7); }} options={[{ value: "once", label: "Once" }, { value: "tiled", label: "All over" }]} />
              <SliderField label="Size" value={size} min={2} max={16} step={0.5} format={(value) => `${value}%`} onChange={setSize} />
              <SliderField label="Opacity" value={opacity} min={5} max={80} format={(value) => `${value}%`} onChange={setOpacity} />
              <div>
                <p className="mb-2 text-[13px] font-medium text-muted">Color</p>
                <div className="flex items-center gap-2">
                  {COLORS.map((option) => <button key={option} type="button" aria-label={`Color ${option}`} aria-pressed={color === option} onClick={() => setColor(option)} className={cn("grid size-10 place-items-center rounded-full border-2", color === option ? "border-coral" : "border-transparent")}><span className="size-6 rounded-full ring-1 ring-line-strong" style={{ background: option }} /></button>)}
                  <label className="ml-auto flex h-10 items-center gap-2 rounded-xl border px-2.5 text-[13px] text-muted">Other<input type="color" value={color} onChange={(event) => setColor(event.target.value)} className="size-6 cursor-pointer rounded border-0 bg-transparent p-0" /></label>
                </div>
              </div>
              <SwitchField label="Burn it in" hint="Makes the watermark much harder to remove. Pages become pictures, so their text can't be selected." checked={burn} onChange={setBurn} />
            </>
          )}
          <FileName value={name} onChange={setName} ending=".pdf" />
          {part === "signature" ? <p className="flex gap-2.5 text-xs leading-relaxed text-faint"><Info className="mt-px size-4 shrink-0" aria-hidden="true" />This places a picture of your signature. It is not a certified electronic signature.</p> : null}
          {notice ? <p role="alert" className="text-[13px] font-medium text-coral-ink">{notice}</p> : null}
        </>
      }
      action={<ExportPanel action="Save PDF" state={state} disabled={!pdf || (stamps.length === 0 && !watermark) || missing.length > 0} onRun={() => void run()} />}
    >
      <PdfHeading entry={entry} />
      {opened.status === "opening" ? <p role="status" className="mt-24 text-center text-sm text-muted">Opening the PDF…</p> : null}
      {opened.status === "damaged" ? <p role="alert" className="mt-24 text-center text-sm text-muted">This PDF is damaged and can&apos;t be opened.</p> : null}
      {opened.status === "locked" ? <LockedHint limited={opened.limited} /> : null}
      {pdf ? <PageStage pdf={pdf} number={number} onNumber={(next) => { setNumber(next); setActive(null); }} stamps={stamps} onStamps={setStamps} active={active} onActive={setActive} watermark={watermark} fontReady={fontReady} /> : null}
      <SignaturePad
        open={pad}
        onOpenChange={setPad}
        kept={status === "signed-in"}
        onDone={(dataUrl) => {
          setPad(false);
          void presets.addSignature(`Signature ${presets.signatures.length + 1}`, dataUrl).then((made) => pdf && put(made), fail);
        }}
      />
    </ToolLayout>
  );
}

export default function SignTool() {
  return <PdfChooser slug="sign-watermark">{(entry, others, pick) => <Signer key={entry.id} entry={entry} others={others} onPick={pick} />}</PdfChooser>;
}
