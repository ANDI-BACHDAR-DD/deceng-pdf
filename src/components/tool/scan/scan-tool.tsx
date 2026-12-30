"use client";

import { motion } from "framer-motion";
import { Camera as CameraIcon, Images, LoaderCircle, Plus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Vignette } from "@/components/hub/vignettes";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { plural } from "@/lib/format";
import type { PageImage } from "@/lib/pdf/images-to-pdf";
import type { PaperSize } from "@/lib/pdf/layout";
import { safeName, save, today } from "@/lib/save";
import { buildPdf } from "@/lib/studio-worker";
import { useAccount } from "@/stores/account";
import { finalPage, useScan, type ScanPage } from "@/stores/scan";
import { useTray } from "@/stores/tray";
import { ExportPanel, type ExportState } from "../export-panel";
import { FileName } from "../file-name";
import { SortableGrid } from "../sortable-grid";
import { EmptyTable, ToolLayout } from "../tool-layout";
import { Camera } from "./camera";
import { FILTERS } from "./filters";
import { PageEditor } from "./page-editor";

function PageCard({ page, index }: { page: ScanPage; index: number }) {
  return (
    <div>
      <div className="relative aspect-[210/297]">
        {page.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={page.preview.url} alt="" draggable={false} className="absolute inset-0 m-auto max-h-full max-w-full rounded-[4px] bg-white shadow-paper" />
        ) : (
          <div className="grid size-full place-items-center rounded-[4px] bg-paper text-pencil/50 shadow-paper">{page.failed ? <span className="px-4 text-center text-[13px]">Open this page to set its corners</span> : <LoaderCircle className="size-5 animate-spin" />}</div>
        )}
      </div>
      <p className="mt-2 text-center font-mono text-xs text-muted">{index + 1}</p>
    </div>
  );
}

export default function ScanTool() {
  const { pages, loading, filter, taken, add, edit, remove, reorder, clear, setFilterForAll } = useScan();
  const tray = useTray((state) => state.files);
  const dragging = useTray((state) => state.dragging);
  const log = useAccount((state) => state.log);
  const [camera, setCamera] = useState(false);
  const [paper, setPaper] = useState<PaperSize>("a4");
  const [name, setName] = useState("");
  const [state, setState] = useState<ExportState>({ status: "idle" });
  useEffect(() => setName(`Scan ${today()}`), []);

  // Photos that lie in the tray come along as pages, each of them once.
  useEffect(() => {
    const fresh = tray.filter((entry) => entry.kind === "image" && !taken.has(entry.id));
    if (fresh.length > 0) void add(fresh.map((entry) => ({ blob: entry.file, name: entry.file.name, trayId: entry.id })));
  }, [tray, taken, add]);

  // A file that was made no longer matches once something changes.
  useEffect(() => setState((old) => (old.status === "working" ? old : { status: "idle" })), [pages, paper]);

  const onPhoto = useCallback((blob: Blob) => void add([{ blob, name: "Photo" }]), [add]);

  async function run() {
    const list = useScan.getState().pages;
    setState({ status: "working", done: 0, total: list.length });
    try {
      const images: PageImage[] = [];
      for (const page of list) {
        images.push(await finalPage(page, paper));
        setState({ status: "working", done: images.length, total: list.length });
      }
      const file = new Blob([await buildPdf(images, { paper, orientation: "auto", marginMm: 0 })], { type: "application/pdf" });
      const fileName = `${safeName(name, "Scan")}.pdf`;
      save(file, fileName);
      setState({ status: "done", blob: file, name: fileName, detail: plural(list.length, "page") });
      void log("SCAN_TO_PDF", list.length, list.reduce((sum, page) => sum + page.source.size, 0), file.size);
    } catch (problem) {
      setState({ status: "failed", message: problem instanceof Error ? problem.message : "The PDF wasn't made. Try again." });
    }
  }

  const same = pages.every((page) => page.filter === pages[0]?.filter) ? (pages[0]?.filter ?? filter) : null;
  return (
    <>
      <ToolLayout
        dragging={dragging}
        empty={pages.length === 0}
        settings={
          <>
            <div>
              <Segmented label="Filter for all pages" columns={2} value={same} onChange={setFilterForAll} options={FILTERS} />
              <p className="mt-2 text-xs leading-relaxed text-faint">{FILTERS.find((option) => option.value === same)?.hint ?? "Pages have different filters."}</p>
            </div>
            <Segmented label="Paper" value={paper} onChange={setPaper} options={[{ value: "a4", label: "A4" }, { value: "letter", label: "Letter" }, { value: "fit", label: "Fit to scan" }]} />
            <FileName value={name} onChange={setName} ending=".pdf" />
          </>
        }
        action={<ExportPanel action={pages.length > 0 ? `Save PDF with ${plural(pages.length, "page")}` : "Save PDF"} state={state} disabled={pages.length === 0 || loading > 0} onRun={() => void run()} />}
      >
        {pages.length === 0 && loading === 0 ? (
          <EmptyTable picture={<motion.div initial="rest" animate={dragging ? "active" : "rest"} className="size-full"><Vignette slug="scan" /></motion.div>} title={dragging ? "Let go to add the photos" : "Photograph a page, or add photos of it"}>
            <Button variant="primary" size="lg" onClick={() => setCamera(true)}><CameraIcon strokeWidth={2} /> Open camera</Button>
            <FilePicker kinds={["image"]}>{(open) => <Button size="lg" onClick={open}><Images strokeWidth={1.75} /> Add photos</Button>}</FilePicker>
          </EmptyTable>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <p className="mr-auto text-sm text-muted">Open a page to set its corners. Drag pages to reorder.</p>
              <Button size="sm" onClick={() => setCamera(true)}><CameraIcon /> Camera</Button>
              <FilePicker kinds={["image"]}>{(open) => <Button size="sm" onClick={open}><Plus /> Photos</Button>}</FilePicker>
              <Button size="sm" variant="ghost" onClick={clear}>Clear</Button>
            </div>
            <SortableGrid
              items={pages}
              onOrder={reorder}
              onOpen={edit}
              render={(page, index) => <PageCard page={page} index={index} />}
              actions={(page, index) => (
                <>
                  <button type="button" onClick={() => edit(page.id)} className="absolute bottom-9 left-1/2 h-9 -translate-x-1/2 rounded-full bg-ink px-4 text-[13px] font-semibold text-canvas shadow-float transition-opacity hoverable:opacity-0 hoverable:group-focus-within:opacity-100 hoverable:group-hover:opacity-100">Edit<span className="sr-only"> page {index + 1}</span></button>
                  <button type="button" onClick={() => remove(page.id)} aria-label={`Remove page ${index + 1}`} className="absolute -top-2 -right-2 grid size-8 place-items-center rounded-full bg-ink text-canvas shadow-float transition-opacity hoverable:opacity-0 hoverable:group-focus-within:opacity-100 hoverable:group-hover:opacity-100"><X className="size-4" /></button>
                </>
              )}
              after={Array.from({ length: loading }, (_, index) => <li key={`loading-${index}`}><div className="grid aspect-[210/297] place-items-center rounded-[4px] border border-dashed border-line-strong text-faint"><LoaderCircle className="size-5 animate-spin" /></div></li>)}
            />
          </>
        )}
      </ToolLayout>
      <Camera open={camera} onClose={() => setCamera(false)} onPhoto={onPhoto} />
      <PageEditor />
    </>
  );
}
