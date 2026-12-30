"use client";

import { AnimatePresence, motion } from "framer-motion";
import { FolderOpen, Plus, ScanLine } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { FilePicker } from "@/components/tray/file-picker";
import { ToolIcon } from "@/components/tool-icon";
import { Button } from "@/components/ui/button";
import { extensionOf } from "@/lib/files";
import { formatBytes, plural } from "@/lib/format";
import { toolsFor } from "@/lib/tools";
import { cn, SPRING } from "@/lib/utils";
import { useTray, type TrayFile } from "@/stores/tray";
import { Lines, Paper, SIGNATURE, Stamp, Table } from "./paper";

/** Where the sheets lie, from the back to the front: at rest, and pushed apart when somebody brings files. */
const SPOTS = [
  { rest: { x: -150, y: 26, rotate: -13 }, open: { x: -232, y: 40, rotate: -19 } },
  { rest: { x: 158, y: 18, rotate: 11 }, open: { x: 236, y: 34, rotate: 18 } },
  { rest: { x: -58, y: -10, rotate: -5 }, open: { x: -168, y: -34, rotate: -11 } },
  { rest: { x: 76, y: -4, rotate: 5 }, open: { x: 176, y: -30, rotate: 10 } },
  { rest: { x: 8, y: 14, rotate: 1 }, open: { x: 0, y: 190, rotate: 2 } },
] as const;

function Letter() {
  return (
    <div className="flex h-full flex-col p-[11%]">
      <span className="h-[5px] w-[46%] rounded-full bg-pencil/75" />
      <Lines widths={[30]} className="mt-2" />
      <Lines widths={[100, 94, 98, 62]} className="mt-6" />
      <Lines widths={[96, 100, 88, 97, 40]} className="mt-4" />
      <div className="relative mt-auto flex h-[24%] items-end">
        <svg viewBox="0 0 112 44" className="w-[58%]" fill="none" stroke="#1c1f2b" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d={SIGNATURE} /></svg>
        <Stamp className="absolute right-0 bottom-0 w-[34%] -rotate-12 opacity-85" />
      </div>
    </div>
  );
}

const EXAMPLES: readonly ReactNode[] = [
  <div key="photo" className="h-full bg-[#c7cbe0] p-[7%]">
    <div className="h-full bg-[#dfe3f3]">
      <svg viewBox="0 0 100 141" className="size-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="141" fill="#c9d3ff" /><circle cx="70" cy="42" r="12" fill="#fff4d6" /><path d="M0 104 34 60l24 32 14-16 28 34v31H0Z" fill="#5b63d6" /><path d="M0 122 26 92l22 24 18-14 34 26v13H0Z" fill="#343a96" /></svg>
    </div>
  </div>,
  <div key="table" className="p-[9%]"><span className="mb-3 block h-[5px] w-[52%] rounded-full bg-pencil/75" /><Table rows={15} /></div>,
  <div key="text" className="p-[11%]"><Lines widths={[60, 100, 96, 100, 92, 98, 54]} /><Lines widths={[100, 95, 99, 90, 34]} className="mt-5" /><div className="mt-5 h-14 rounded-[2px] bg-coral/15" /><Lines widths={[97, 100, 91, 60]} className="mt-5" /></div>,
  <div key="id" className="p-[9%]">
    <div className="rounded-[4px] border border-pencil/15 bg-[#e4ecff] p-2"><div className="flex gap-2"><div className="flex-1 pt-0.5"><span className="mb-2 block h-1 w-[80%] rounded-full bg-[#4f46e5]" /><Lines widths={[90, 70, 84, 50]} /></div><div className="h-12 w-9 rounded-[2px] bg-coral/70" /></div></div>
    <p className="absolute inset-0 grid -rotate-[32deg] place-items-center text-center text-[13px] leading-tight font-bold text-coral/45">FOR VERIFICATION<br />ONLY</p>
  </div>,
  <Letter key="letter" />,
];

function Preview({ entry }: { entry: TrayFile }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (entry.kind !== "image") return;
    const made = URL.createObjectURL(entry.file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [entry]);
  const color = entry.kind === "pdf" ? "text-[#be123c]" : entry.kind === "image" ? "text-[#4338ca]" : "text-[#047857]";
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1">
        {/* A blob from this tab: there is nothing for an image service to do. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="" draggable={false} className="size-full object-cover" /> : entry.kind === "sheet" ? <div className="p-[9%]"><Table rows={11} /></div> : <div className="p-[11%]"><Lines widths={[50, 100, 96, 90, 98, 72]} /><Lines widths={[100, 94, 99, 40]} className="mt-4" /></div>}
      </div>
      <div className="border-t border-pencil/10 bg-paper px-[8%] py-[7%]">
        <p className={cn("font-mono text-[11px] font-bold", color)}>{extensionOf(entry.file.name)}</p>
        <p className="mt-0.5 truncate text-[11.5px] font-semibold">{entry.file.name}</p>
      </div>
    </div>
  );
}

function Ruler() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 hidden h-7 overflow-hidden text-mat-mark sm:block" style={{ color: "var(--mat-mark)" }}>
      <div className="absolute inset-x-0 top-0 h-[7px]" style={{ backgroundImage: "repeating-linear-gradient(90deg, currentColor 0 1px, transparent 1px 10px)" }} />
      <div className="absolute inset-x-0 top-0 h-3" style={{ backgroundImage: "repeating-linear-gradient(90deg, currentColor 0 1px, transparent 1px 100px)" }} />
      {Array.from({ length: 24 }, (_, index) => <span key={index} className="absolute top-3 font-mono text-[9.5px]" style={{ left: (index + 1) * 100 + 4 }}>{(index + 1) * 5}</span>)}
    </div>
  );
}

/** The table itself. Sheets can be picked up; they slide back when let go. */
export function DropStage() {
  const files = useTray((state) => state.files);
  const dragging = useTray((state) => state.dragging);
  const clear = useTray((state) => state.clear);
  const openTray = useTray((state) => state.setSheetOpen);
  const [canDrag, setCanDrag] = useState(false);
  // On a touch screen a finger on a sheet means scrolling.
  useEffect(() => setCanDrag(window.matchMedia("(hover: hover) and (pointer: fine)").matches), []);

  const filled = files.length > 0;
  const onTable = files.slice(-5);
  const size = files.reduce((sum, entry) => sum + entry.file.size, 0);
  const tools = toolsFor(files.map((entry) => entry.kind)).slice(0, 4);

  return (
    <section aria-label="Add documents" className={cn("mat relative isolate overflow-hidden rounded-[28px] border transition-colors duration-200", dragging && "border-coral")}>
      <Ruler />
      <div className="grid lg:min-h-[460px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
        <div className="relative z-10 flex flex-col justify-center px-5 pt-9 sm:px-8 sm:pt-14 lg:py-14 lg:pr-0 lg:pl-11">
          {filled ? (
            <div>
              <h1 className="text-[30px] leading-[1.08] font-bold tracking-[-0.035em] sm:text-[42px]">{plural(files.length, "file")} on the table</h1>
              <p className="mt-3 text-[15px] text-muted"><span className="font-mono text-ink tabular-nums">{formatBytes(size)}</span> in memory. What do you want to do?</p>
              <ul className="mt-6 grid max-w-[460px] gap-2 sm:grid-cols-2">
                {tools.map((tool) => (
                  <li key={tool.slug}>
                    <Link href={`/tools/${tool.slug}`} className="flex h-14 items-center gap-3 rounded-2xl border border-line-strong bg-raised px-4 text-sm font-semibold transition-colors hover:border-coral">
                      <ToolIcon slug={tool.slug} className="size-[19px] shrink-0 text-coral-ink" />
                      <span className="truncate">{tool.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-1">
                <FilePicker>{(open) => <Button variant="ghost" size="sm" onClick={open}><Plus /> Add more</Button>}</FilePicker>
                <Button variant="ghost" size="sm" onClick={clear}>Clear the table</Button>
              </div>
            </div>
          ) : (
            <div>
              <h1 className="text-[36px] leading-[1.04] font-bold tracking-[-0.045em] whitespace-nowrap sm:text-[54px] lg:text-[44px] xl:text-[58px]">
                Drop a document.<br />It stays with you.
              </h1>
              <p className="mt-5 max-w-[42ch] text-[15px] leading-relaxed text-muted sm:text-base">Scan, convert, compress and sign on your own device. PDF, photos, Excel and CSV open right in this tab.</p>
              <div className="mt-7 grid grid-cols-2 gap-2.5 sm:flex [&>*]:px-3 sm:[&>*]:px-5">
                <FilePicker>{(open) => <Button variant="primary" size="lg" onClick={open}><FolderOpen strokeWidth={2} /> Choose files</Button>}</FilePicker>
                <Button asChild size="lg"><Link href="/tools/scan"><ScanLine strokeWidth={1.75} /> <span className="sm:hidden">Use camera</span><span className="hidden sm:inline">Scan with camera</span></Link></Button>
              </div>
            </div>
          )}
        </div>

        <div className="relative h-[250px] sm:h-[330px] lg:h-auto">
          <div className="absolute top-[17%] left-1/2 w-[172px] -translate-x-1/2 sm:top-1/2 sm:-translate-y-1/2 lg:w-[212px]">
            {/* The outlines printed on the mat. */}
            <div aria-hidden="true" className="absolute -inset-[13%] hidden rounded-[6px] border border-dashed sm:block" style={{ borderColor: "var(--mat-mark)" }}>
              <span className="absolute right-0 -bottom-[19px] font-mono text-[10px]" style={{ color: "var(--mat-mark)" }}>A4 210 × 297</span>
            </div>
            <AnimatePresence>
              {dragging ? (
                <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={SPRING} className="absolute inset-0 z-20 grid place-items-center rounded-[10px] border-2 border-dashed border-coral bg-[color-mix(in_srgb,var(--mat)_86%,#f43f5e)] text-center">
                  <span className="px-4 text-[15px] font-semibold">Let go to open them here</span>
                </motion.div>
              ) : null}
            </AnimatePresence>
            <div className="relative aspect-[210/297]">
              <AnimatePresence>
                {filled
                  ? onTable.map((entry, index) => {
                      const spot = SPOTS[index + SPOTS.length - onTable.length] ?? SPOTS[4];
                      return (
                        <motion.button key={entry.id} type="button" onClick={() => openTray(true)} aria-label={`${entry.file.name}, show all files`} className="absolute inset-0 rounded-[4px] text-left" initial={{ y: -260, rotate: 0, opacity: 0 }} animate={{ ...(dragging ? spot.open : spot.rest), opacity: 1 }} exit={{ y: 260, opacity: 0 }} whileHover={{ y: spot.rest.y - 12 }} transition={SPRING}>
                          <Paper className="size-full"><Preview entry={entry} /></Paper>
                        </motion.button>
                      );
                    })
                  : EXAMPLES.map((example, index) => {
                      const spot = SPOTS[index] ?? SPOTS[4];
                      return (
                        <motion.div key={index} aria-hidden="true" className={cn("absolute inset-0", canDrag && "cursor-grab active:cursor-grabbing")} initial={false} animate={dragging ? spot.open : spot.rest} exit={{ y: 260, opacity: 0 }} transition={SPRING} drag={canDrag} dragSnapToOrigin dragElastic={0.6} whileDrag={{ scale: 1.05, rotate: 0, zIndex: 10 }}>
                          <Paper className="size-full">{example}</Paper>
                        </motion.div>
                      );
                    })}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
