"use client";

import { motion } from "framer-motion";
import { FolderOpen, LoaderCircle, Plus, RotateCw, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Vignette } from "@/components/hub/vignettes";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { useThumb } from "@/hooks/use-thumb";
import { plural } from "@/lib/format";
import { forPdf } from "@/lib/image/canvas";
import type { PageImage } from "@/lib/pdf/images-to-pdf";
import { place, type LayoutOptions, type Orientation, type PaperSize } from "@/lib/pdf/layout";
import { baseName, safeName, save } from "@/lib/save";
import { buildPdf } from "@/lib/studio-worker";
import { useAccount } from "@/stores/account";
import { useTray, type TrayFile } from "@/stores/tray";
import { ExportPanel, type ExportState } from "../export-panel";
import { FileName } from "../file-name";
import { SortableGrid } from "../sortable-grid";
import { EmptyTable, ToolLayout } from "../tool-layout";

/** The page as it will be in the PDF, drawn from the same layout that builds the file. */
function PagePreview({ entry, index, turns, layout }: { entry: TrayFile; index: number; turns: number; layout: LayoutOptions }) {
  const thumb = useThumb(entry.file);
  if (thumb === "broken" || !thumb) {
    return (
      <div>
        <div className="grid aspect-[210/297] place-items-center rounded-[4px] bg-paper px-4 text-center text-[13px] text-pencil/60 shadow-paper">{thumb ? "This picture is damaged. Remove it to go on." : <LoaderCircle className="size-5 animate-spin" />}</div>
        <p className="mt-2 text-center font-mono text-xs text-muted">{index + 1}</p>
      </div>
    );
  }
  const sideways = turns % 2 === 1;
  const seen = sideways ? { width: thumb.height, height: thumb.width } : thumb;
  const { page, image } = place(seen, layout);
  const ratio = page.width / page.height;
  const percent = (value: number, whole: number) => `${(value / whole) * 100}%`;
  return (
    <div>
      <div className="grid aspect-[210/297] place-items-center [container-type:size]">
        <div className="relative overflow-hidden rounded-[3px] bg-white shadow-paper" style={{ aspectRatio: ratio, width: `min(100cqw, calc(100cqh * ${ratio}))` }}>
          <div className="absolute overflow-hidden" style={{ left: percent(image.x, page.width), top: percent(page.height - image.y - image.height, page.height), width: percent(image.width, page.width), height: percent(image.height, page.height) }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumb.url} alt="" draggable={false} className="absolute top-1/2 left-1/2 max-w-none" style={{ width: sideways ? percent(image.height, image.width) : "100%", height: sideways ? percent(image.width, image.height) : "100%", transform: `translate(-50%, -50%) rotate(${turns * 90}deg)` }} />
          </div>
        </div>
      </div>
      <p className="mt-2 truncate px-1 text-center text-xs text-muted" title={entry.file.name}><span className="font-mono">{index + 1}</span>&ensp;{entry.file.name}</p>
    </div>
  );
}

export default function ImagesTool() {
  const files = useTray((state) => state.files);
  const { dragging, remove, reorder } = useTray();
  const log = useAccount((state) => state.log);
  const [turns, setTurns] = useState<Record<string, number>>({});
  const [paper, setPaper] = useState<PaperSize>("a4");
  const [orientation, setOrientation] = useState<Orientation>("auto");
  const [margin, setMargin] = useState<"0" | "10" | "20">("0");
  const [name, setName] = useState<string | null>(null);
  const [state, setState] = useState<ExportState>({ status: "idle" });
  const images = useMemo(() => files.filter((entry) => entry.kind === "image").map((entry) => ({ ...entry, name: entry.file.name })), [files]);
  const layout: LayoutOptions = { paper, orientation, marginMm: Number(margin) };
  const suggested = images[0] ? baseName(images[0].name) : "Images";
  const order = images.map((entry) => entry.id).join();

  useEffect(() => setState((old) => (old.status === "working" ? old : { status: "idle" })), [order, turns, paper, orientation, margin]);

  async function run() {
    setState({ status: "working", done: 0, total: images.length });
    try {
      const pages: PageImage[] = [];
      for (const entry of images) {
        const ready = await forPdf(entry.file);
        pages.push({ kind: "file", bytes: ready.bytes, turns: ready.turns + (turns[entry.id] ?? 0) });
      }
      const bytes = await buildPdf(pages, layout, (done) => setState({ status: "working", done, total: images.length }));
      const file = new Blob([bytes], { type: "application/pdf" });
      const fileName = `${safeName(name ?? suggested, "Images")}.pdf`;
      save(file, fileName);
      setState({ status: "done", blob: file, name: fileName, detail: plural(images.length, "page") });
      void log("IMAGES_TO_PDF", images.length, images.reduce((sum, entry) => sum + entry.file.size, 0), file.size);
    } catch (problem) {
      setState({ status: "failed", message: problem instanceof Error ? problem.message : "The PDF wasn't made. Try again." });
    }
  }

  const button = "grid size-8 place-items-center rounded-full bg-ink text-canvas shadow-float transition-opacity hoverable:opacity-0 hoverable:group-focus-within:opacity-100 hoverable:group-hover:opacity-100 [&_svg]:size-4";
  return (
    <ToolLayout
      dragging={dragging}
      empty={images.length === 0}
      settings={
        <>
          <Segmented label="Page size" value={paper} onChange={setPaper} options={[{ value: "a4", label: "A4" }, { value: "letter", label: "Letter" }, { value: "fit", label: "Fit to image" }]} />
          {paper !== "fit" ? <Segmented label="Orientation" value={orientation} onChange={setOrientation} options={[{ value: "auto", label: "Auto" }, { value: "portrait", label: "Portrait" }, { value: "landscape", label: "Landscape" }]} /> : null}
          <Segmented label="Margin" value={margin} onChange={setMargin} options={[{ value: "0", label: "None" }, { value: "10", label: "10 mm" }, { value: "20", label: "20 mm" }]} />
          <FileName value={name ?? suggested} onChange={setName} ending=".pdf" />
        </>
      }
      action={<ExportPanel action={images.length > 0 ? `Save PDF with ${plural(images.length, "page")}` : "Save PDF"} state={state} disabled={images.length === 0} onRun={() => void run()} />}
    >
      {images.length === 0 ? (
        <EmptyTable picture={<motion.div initial="rest" animate={dragging ? "active" : "rest"} className="size-full"><Vignette slug="images-to-pdf" /></motion.div>} title={dragging ? "Let go to add the images" : "Add JPG, PNG or WebP images"}>
          <FilePicker kinds={["image"]}>{(open) => <Button variant="primary" size="lg" onClick={open}><FolderOpen strokeWidth={2} /> Choose images</Button>}</FilePicker>
        </EmptyTable>
      ) : (
        <>
          <div className="mb-5 flex items-center justify-between gap-3">
            <p className="text-sm text-muted">Drag to reorder.</p>
            <FilePicker kinds={["image"]}>{(open) => <Button size="sm" onClick={open}><Plus /> Add images</Button>}</FilePicker>
          </div>
          <SortableGrid
            items={images}
            onOrder={reorder}
            render={(entry, index) => <PagePreview entry={entry} index={index} turns={turns[entry.id] ?? 0} layout={layout} />}
            actions={(entry) => (
              <div className="absolute -top-2 -right-2 flex gap-1.5">
                <button type="button" aria-label={`Rotate ${entry.name}`} onClick={() => setTurns((old) => ({ ...old, [entry.id]: ((old[entry.id] ?? 0) + 1) % 4 }))} className={button}><RotateCw /></button>
                <button type="button" aria-label={`Remove ${entry.name}`} onClick={() => remove(entry.id)} className={button}><X /></button>
              </div>
            )}
          />
        </>
      )}
    </ToolLayout>
  );
}
