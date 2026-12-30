"use client";

import { motion } from "framer-motion";
import { Check, Copy, Expand, FolderOpen, LoaderCircle, Plus, RotateCcw, RotateCw, Trash2, Undo2, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useMemo, useState } from "react";
import { Vignette } from "@/components/hub/vignettes";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { plural } from "@/lib/format";
import { formatPageRange, parsePageRange } from "@/lib/page-range";
import { asPdf, bytesOf, edit } from "@/lib/pdf/edit";
import { splitRanges, type PagePick } from "@/lib/pdf/organize";
import { baseName, safeName, save } from "@/lib/save";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useOrganize, type OpenDoc, type PageCard } from "@/stores/organize";
import { useTray } from "@/stores/tray";
import { ExportPanel, type ExportState } from "../export-panel";
import { FileName } from "../file-name";
import { LockedHint } from "../pdf/locked-hint";
import { PagePicture } from "../pdf/page-picture";
import { SortableGrid } from "../sortable-grid";
import { EmptyTable, ToolLayout } from "../tool-layout";

/** Tells the pages of different files apart. */
const TABS = ["bg-coral text-on-coral", "bg-[#4f46e5] text-white", "bg-emerald text-[#02180f]", "bg-[#f59e0b] text-[#241500]", "bg-[#0891b2] text-white", "bg-[#a21caf] text-white"] as const;

function Large({ card, doc, onClose }: { card: PageCard | null; doc: OpenDoc | undefined; onClose: () => void }) {
  return (
    <Dialog.Root open={card !== null && doc !== undefined} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-0 z-50 p-4 pt-16 outline-none md:p-14" onClick={onClose}>
          <Dialog.Title className="sr-only">{card?.name ?? "Page"}</Dialog.Title>
          <Dialog.Close aria-label="Close" className="absolute top-3 right-3 grid size-11 place-items-center rounded-full bg-white/12 text-white hover:bg-white/25"><X className="size-5" /></Dialog.Close>
          {card && doc ? <PagePicture pdf={doc.pdf} number={card.page + 1} turns={card.turns} detail={1700} /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default function OrganizeTool() {
  const files = useTray((state) => state.files);
  const dragging = useTray((state) => state.dragging);
  const log = useAccount((state) => state.log);
  const { docs, pages, past, refused, opening, sync, change, undo } = useOrganize();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [large, setLarge] = useState<PageCard | null>(null);
  const [mode, setMode] = useState<"all" | "selection" | "split">("all");
  const [typed, setTyped] = useState<string | null>(null);
  const [ranges, setRanges] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [state, setState] = useState<ExportState>({ status: "idle" });

  useEffect(() => void sync(files), [files, sync]);
  useEffect(() => setState((old) => (old.status === "working" ? old : { status: "idle" })), [pages, selected, mode, ranges]);

  const chosen = useMemo(() => pages.filter((page) => selected.has(page.id)), [pages, selected]);
  const positions = useMemo(() => formatPageRange(pages.flatMap((page, index) => (selected.has(page.id) ? [index + 1] : []))), [pages, selected]);
  const typedRange = typed === null || typed.trim() === "" ? null : parsePageRange(typed, pages.length);
  const split = useMemo(() => splitRanges(ranges, pages.length, parsePageRange), [ranges, pages.length]);
  const docOf = (id: string) => docs.find((doc) => doc.id === id);
  const suggested = docs.length > 1 ? "Merged" : docs[0] ? `${baseName(docs[0].file.name)} edited` : "Pages";

  function toggle(id: string) {
    setTyped(null);
    setSelected((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function type(text: string) {
    setTyped(text);
    const range = text.trim() === "" ? null : parsePageRange(text, pages.length);
    if (range === null) setSelected(new Set());
    else if (range.ok) setSelected(new Set(range.pages.map((page) => pages[page - 1]!.id)));
  }

  const turn = (by: number) => change((list) => list.map((page) => (selected.has(page.id) ? { ...page, turns: (page.turns + by + 4) % 4 } : page)));
  const duplicate = () => change((list) => list.flatMap((page) => (selected.has(page.id) ? [page, { ...page, id: crypto.randomUUID() }] : [page])));
  function remove(ids: ReadonlySet<string>) {
    change((list) => list.filter((page) => !ids.has(page.id)));
    setSelected(new Set([...selected].filter((id) => !ids.has(id))));
    setTyped(null);
  }

  const groups: PageCard[][] = mode === "all" ? [pages] : mode === "selection" ? [chosen] : split.ok ? split.groups.map((group) => group.map((number) => pages[number - 1]!)) : [];
  const ready = groups.length > 0 && groups.every((group) => group.length > 0);

  async function run() {
    setState({ status: "working", done: 0, total: groups.length, label: "Putting the pages together" });
    try {
      const pick = (card: PageCard): PagePick => ({ source: docs.findIndex((doc) => doc.id === card.doc), page: card.page, turns: card.turns });
      const sources = await Promise.all(docs.map((doc) => bytesOf(doc.file)));
      const results = await edit("organize", { files: sources, groups: groups.map((group) => group.map(pick)) }, (done) => setState({ status: "working", done, total: groups.length, label: `File ${Math.min(done + 1, groups.length)} of ${groups.length}` }));
      const base = safeName(name ?? suggested, "Pages");
      let blob: Blob;
      let fileName: string;
      if (results.length === 1) {
        blob = asPdf(results[0]!);
        fileName = `${base}.pdf`;
      } else {
        const { default: JsZip } = await import("jszip");
        const zip = new JsZip();
        const digits = String(results.length).length;
        results.forEach((bytes, index) => zip.file(`${base} ${String(index + 1).padStart(digits, "0")}.pdf`, bytes));
        blob = await zip.generateAsync({ type: "blob", compression: "STORE", mimeType: "application/zip" });
        fileName = `${base}.zip`;
      }
      save(blob, fileName);
      const count = groups.reduce((sum, group) => sum + group.length, 0);
      setState({ status: "done", blob, name: fileName, detail: results.length > 1 ? `${plural(results.length, "PDF")} with ${plural(count, "page")}` : plural(count, "page") });
      void log("ORGANIZE_PDF", docs.length, docs.reduce((sum, doc) => sum + doc.file.size, 0), blob.size);
    } catch (problem) {
      setState({ status: "failed", message: problem instanceof Error ? problem.message : "The PDF wasn't made. Try again." });
    }
  }

  const blocked = Object.entries(refused).flatMap(([id, why]) => {
    const entry = files.find((file) => file.id === id);
    return entry ? [{ id, why, name: entry.file.name }] : [];
  });
  const tool = "flex h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-semibold text-muted transition-colors hover:bg-raised-2 hover:text-ink [&_svg]:size-4";
  const round = "grid size-8 place-items-center rounded-full bg-ink text-canvas shadow-float transition-opacity hoverable:opacity-0 hoverable:group-focus-within:opacity-100 hoverable:group-hover:opacity-100 [&_svg]:size-4";
  const action = mode === "split" ? (split.ok ? (split.groups.length === 1 ? "Save PDF" : `Save ${split.groups.length} PDFs as ZIP`) : "Save PDFs") : mode === "selection" ? (chosen.length > 0 ? `Save ${plural(chosen.length, "page")}` : "Select pages first") : pages.length > 0 ? `Save PDF with ${plural(pages.length, "page")}` : "Save PDF";

  return (
    <>
      <ToolLayout
        dragging={dragging}
        empty={pages.length === 0}
        settings={
          <>
            <div>
              <label htmlFor="organize-range" className="mb-2 block text-[13px] font-medium text-muted">Select pages</label>
              <input id="organize-range" value={typed ?? positions} onChange={(event) => type(event.target.value)} disabled={pages.length === 0} placeholder="1-3, 5" autoComplete="off" aria-invalid={typedRange?.ok === false} className="h-12 w-full rounded-[14px] border border-line-strong bg-canvas px-3.5 font-mono text-base placeholder:font-sans placeholder:text-faint focus:border-indigo sm:text-[14px]" />
              <p role="status" className={cn("mt-1.5 text-xs", typedRange?.ok === false ? "font-medium text-coral-ink" : "text-faint")}>{typedRange?.ok === false ? typedRange.error : chosen.length > 0 ? `${plural(chosen.length, "page")} selected` : "Or tap pages to select them"}</p>
            </div>
            <Segmented label="Save" value={mode} onChange={setMode} options={[{ value: "all", label: "All pages" }, { value: "selection", label: "Selection" }, { value: "split", label: "Split" }]} />
            {mode === "split" ? (
              <div>
                <label htmlFor="organize-split" className="mb-2 block text-[13px] font-medium text-muted">One file for each range</label>
                <input id="organize-split" value={ranges} onChange={(event) => setRanges(event.target.value)} placeholder="1-3, 4-10" autoComplete="off" aria-invalid={!split.ok} className="h-12 w-full rounded-[14px] border border-line-strong bg-canvas px-3.5 font-mono text-base placeholder:font-sans placeholder:text-faint focus:border-indigo sm:text-[14px]" />
                <p role="status" className={cn("mt-1.5 text-xs", split.ok ? "text-faint" : "font-medium text-coral-ink")}>{!split.ok ? split.error : ranges.trim() === "" ? "Left empty, every page becomes a file." : `Makes ${plural(split.groups.length, "file")}`}</p>
              </div>
            ) : null}
            <FileName value={name ?? suggested} onChange={setName} ending={mode === "split" && split.ok && split.groups.length > 1 ? ".zip" : ".pdf"} />
          </>
        }
        action={<ExportPanel action={action} state={state} disabled={!ready || opening > 0} onRun={() => void run()} />}
      >
        {pages.length === 0 && opening === 0 && blocked.length === 0 && past.length === 0 ? (
          <EmptyTable picture={<motion.div initial="rest" animate={dragging ? "active" : "rest"} className="size-full"><Vignette slug="organize" /></motion.div>} title={dragging ? "Let go to open the PDFs" : "Open one PDF, or several to merge"}>
            <FilePicker kinds={["pdf"]}>{(open) => <Button variant="primary" size="lg" onClick={open}><FolderOpen strokeWidth={2} /> Choose PDFs</Button>}</FilePicker>
          </EmptyTable>
        ) : (
          <>
            <div className="mb-5 flex min-h-9 flex-wrap items-center gap-1">
              {chosen.length > 0 ? (
                <div role="toolbar" aria-label="Selected pages" className="mr-auto flex flex-wrap items-center gap-0.5 rounded-xl border bg-raised p-1">
                  <button type="button" className={tool} onClick={() => turn(-1)} aria-label="Rotate left"><RotateCcw /></button>
                  <button type="button" className={tool} onClick={() => turn(1)} aria-label="Rotate right"><RotateCw /></button>
                  <button type="button" className={tool} onClick={duplicate}><Copy />Duplicate</button>
                  <button type="button" className={tool} onClick={() => remove(selected)}><Trash2 />Delete</button>
                  <button type="button" className={tool} onClick={() => { setSelected(new Set()); setTyped(null); }} aria-label="Clear the selection"><X /></button>
                </div>
              ) : (
                <p className="mr-auto text-sm text-muted">Drag pages to reorder. Tap to select.</p>
              )}
              <button type="button" className={cn(tool, "disabled:opacity-30")} disabled={past.length === 0} onClick={undo}><Undo2 />Undo</button>
              <FilePicker kinds={["pdf"]}>{(open) => <Button size="sm" onClick={open}><Plus /> Add PDFs</Button>}</FilePicker>
            </div>
            {docs.length > 1 ? (
              <ul className="mb-5 flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-muted">
                {docs.map((doc, index) => <li key={doc.id} className="flex min-w-0 items-center gap-2"><span className={cn("grid size-5 shrink-0 place-items-center rounded-[5px] font-mono text-[11px] font-bold", TABS[index % TABS.length])}>{String.fromCharCode(65 + (index % 26))}</span><span className="max-w-[220px] truncate">{doc.file.name}</span></li>)}
              </ul>
            ) : null}
            {blocked.map(({ id, why, name: file }) => (why === "damaged" ? <p key={id} role="alert" className="mb-4 text-center text-sm text-coral-ink">{file} is damaged and can&apos;t be opened.</p> : <LockedHint key={id} name={file} limited={why === "limited"} />))}
            <SortableGrid
              items={pages}
              onOrder={(ids) => change((list) => ids.flatMap((id) => list.find((page) => page.id === id) ?? []))}
              onOpen={toggle}
              render={(card, index) => {
                const doc = docOf(card.doc);
                const picked = selected.has(card.id);
                return (
                  <div>
                    <div className="relative aspect-[210/297]">
                      {doc ? <PagePicture pdf={doc.pdf} number={card.page + 1} turns={card.turns} className={cn("outline-2 outline-offset-4", picked ? "outline-coral" : "outline-transparent")} /> : null}
                    </div>
                    <p className="mt-2.5 flex items-center justify-center gap-1.5 font-mono text-xs text-muted">
                      {docs.length > 1 ? <span className={cn("grid size-4 place-items-center rounded-[4px] text-[9.5px] font-bold", TABS[docs.findIndex((item) => item.id === card.doc) % TABS.length])}>{String.fromCharCode(65 + (docs.findIndex((item) => item.id === card.doc) % 26))}</span> : null}
                      <span className={cn("flex items-center gap-1", picked && "font-semibold text-ink")}>{index + 1}{picked ? <span className="grid size-4 place-items-center rounded-full bg-coral text-on-coral"><Check className="size-2.5" strokeWidth={4} aria-hidden="true" /></span> : null}</span>
                    </p>
                  </div>
                );
              }}
              actions={(card, index) => (
                <div className="absolute -top-2 -right-2 flex gap-1">
                  <button type="button" aria-label={`Look at page ${index + 1}`} onClick={() => setLarge(card)} className={round}><Expand /></button>
                  <button type="button" aria-label={`Delete page ${index + 1}`} onClick={() => remove(new Set([card.id]))} className={round}><X /></button>
                </div>
              )}
              after={opening > 0 ? <li><div className="grid aspect-[210/297] place-items-center rounded-[4px] border border-dashed border-line-strong text-faint"><LoaderCircle className="size-5 animate-spin" /></div></li> : null}
            />
          </>
        )}
      </ToolLayout>
      <Large card={large} doc={large ? docOf(large.doc) : undefined} onClose={() => setLarge(null)} />
    </>
  );
}
