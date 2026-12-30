"use client";

import { motion } from "framer-motion";
import { FolderOpen, Hourglass, Plus } from "lucide-react";
import { Vignette } from "@/components/hub/vignettes";
import { FileList } from "@/components/tray/file-list";
import { FilePicker } from "@/components/tray/file-picker";
import { Button } from "@/components/ui/button";
import type { FileKind } from "@/lib/files";
import { formatBytes, plural } from "@/lib/format";
import { toolBySlug, type ToolSlug } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { useTray } from "@/stores/tray";

const TAKES: Record<FileKind, string> = { pdf: "PDF files", image: "JPG, PNG or WebP photos", sheet: "Excel or CSV files" };

export function ToolWorkspace({ slug }: { slug: ToolSlug }) {
  const tool = toolBySlug(slug);
  const all = useTray((state) => state.files);
  const dragging = useTray((state) => state.dragging);
  if (!tool) return null;
  const files = all.filter((entry) => tool.accepts.includes(entry.kind));
  const others = all.length - files.length;
  const size = files.reduce((sum, entry) => sum + entry.file.size, 0);
  const takes = tool.accepts.map((kind) => TAKES[kind]).join(", ");

  return (
    <div className="mx-auto max-w-[1280px]">
      <h1 className="pt-3 text-[32px] leading-[1.05] font-bold tracking-[-0.04em] md:pt-5 md:text-[46px]">{tool.name}</h1>
      <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-muted md:text-base">{tool.description}</p>

      <div className="mt-7 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] md:mt-9">
        <section aria-label="Files" className={cn("mat flex min-h-[340px] flex-col rounded-[28px] border transition-colors lg:min-h-[480px]", dragging && "border-coral")}>
          {files.length === 0 ? (
            <div className="grid flex-1 grid-cols-1 place-items-center p-6 text-center">
              <div className="w-full">
                <motion.div initial="rest" animate={dragging ? "active" : "rest"} className="mx-auto h-[200px] w-[300px] max-w-full md:h-[240px] md:w-[340px]"><Vignette slug={slug} /></motion.div>
                <p className="mt-6 text-lg font-semibold tracking-[-0.02em]">{dragging ? "Let go to open" : `Add ${takes}`}</p>
                <FilePicker kinds={tool.accepts}>{(open) => <Button variant="primary" size="lg" className="mt-4" onClick={open}><FolderOpen strokeWidth={2} /> Choose files</Button>}</FilePicker>
              </div>
            </div>
          ) : (
            <div className="m-3 flex-1 rounded-[20px] border bg-raised p-4 md:m-5 md:p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold">{plural(files.length, "file")} <span className="ml-1.5 font-mono text-[13px] font-normal text-muted tabular-nums">{formatBytes(size)}</span></p>
                <FilePicker kinds={tool.accepts}>{(open) => <Button size="sm" onClick={open}><Plus /> Add files</Button>}</FilePicker>
              </div>
              <FileList files={files} className="mt-3" />
            </div>
          )}
          {others > 0 ? <p className="px-6 pb-5 text-center text-[13px] text-muted">{plural(others, "other file")} in your tray {others === 1 ? "doesn't" : "don't"} fit this tool.</p> : null}
        </section>

        <aside className="flex flex-col rounded-[28px] border bg-raised p-6 md:p-7">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">What you will be able to do</h2>
          <ul className="mt-4 divide-y">
            {tool.steps.map((step) => <li key={step} className="py-3.5 text-[15px] leading-snug first:pt-0">{step}</li>)}
          </ul>
          <div className="mt-auto pt-6">
            <div className="flex gap-3.5 rounded-2xl bg-raised-2 p-4">
              <Hourglass className="mt-0.5 size-[18px] shrink-0 text-indigo-ink" strokeWidth={1.75} aria-hidden="true" />
              <p className="text-sm leading-relaxed"><span className="font-semibold">This tool is not finished yet.</span> <span className="text-muted">It arrives in phase {tool.phase}. You can already open files and see how they are kept.</span></p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
