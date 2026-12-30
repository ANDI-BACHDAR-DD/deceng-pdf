"use client";

import { ChevronLeft, ChevronRight, Maximize, RotateCw, ScanSearch, Trash2 } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { readPixels } from "@/lib/image/canvas";
import { findPageShares } from "@/lib/scan/detect";
import { inset } from "@/lib/scan/geometry";
import { cn } from "@/lib/utils";
import { DETECTION, useScan, type ScanPage } from "@/stores/scan";
import { CornerEditor } from "./corner-editor";
import { FILTERS } from "./filters";

function Result({ page }: { page: ScanPage }) {
  return (
    <div className="relative grid size-full min-h-0 place-items-center">
      {page.preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={page.preview.url} alt="The finished page" className="absolute inset-0 m-auto max-h-full max-w-full rounded-[4px] bg-white shadow-paper" />
      ) : (
        <p className="text-sm text-muted">{page.failed ? "This page can't be shown. Try other corners." : "Straightening the page…"}</p>
      )}
    </div>
  );
}

/** One page over the whole screen: the photo with its corners, and the finished page beside it, or behind a switch on a phone. */
export function PageEditor() {
  const { pages, editing, edit, setCorners, setFilter, rotate, remove } = useScan();
  const [view, setView] = useState<"corners" | "result">("corners");
  const [missed, setMissed] = useState(false);
  const index = pages.findIndex((page) => page.id === editing);
  const page = pages[index];

  function show(at: number) {
    setMissed(false);
    edit(pages[at]?.id ?? null);
  }

  async function detect(target: ScanPage) {
    const found = findPageShares(await readPixels(target.source, DETECTION));
    setMissed(!found);
    if (found) setCorners(target.id, found);
  }

  const tool = "flex h-11 items-center gap-2 rounded-xl px-3 text-[13.5px] font-semibold text-muted transition-colors hover:bg-raised-2 hover:text-ink [&_svg]:size-[18px]";
  return (
    <Dialog.Root open={page !== undefined} onOpenChange={(open) => !open && show(-1)}>
      <Dialog.Portal>
        <Dialog.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex flex-col bg-canvas pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-ink outline-none">
          {page ? (
            <>
              <header className="flex h-[60px] shrink-0 items-center gap-1 px-3 md:px-5">
                <button type="button" aria-label="Previous page" disabled={index === 0} onClick={() => show(index - 1)} className="grid size-10 place-items-center rounded-xl text-muted hover:bg-raised-2 hover:text-ink disabled:opacity-30"><ChevronLeft className="size-5" /></button>
                <Dialog.Title className="min-w-[92px] text-center text-[15px] font-semibold">Page {index + 1} of {pages.length}</Dialog.Title>
                <button type="button" aria-label="Next page" disabled={index === pages.length - 1} onClick={() => show(index + 1)} className="grid size-10 place-items-center rounded-xl text-muted hover:bg-raised-2 hover:text-ink disabled:opacity-30"><ChevronRight className="size-5" /></button>
                <div className="ml-auto flex items-center gap-1">
                  <button type="button" aria-label="Delete this page" onClick={() => { const next = pages[index + 1] ?? pages[index - 1]; remove(page.id); edit(next?.id ?? null); }} className="grid size-10 place-items-center rounded-xl text-muted hover:bg-raised-2 hover:text-ink"><Trash2 className="size-[18px]" strokeWidth={1.75} /></button>
                  <Button variant="primary" size="sm" className="ml-1 h-10 px-5" onClick={() => show(-1)}>Done</Button>
                </div>
              </header>

              <div role="group" aria-label="View" className="mx-3 mb-3 grid shrink-0 grid-cols-2 rounded-xl bg-raised-2 p-1 md:hidden">
                {(["corners", "result"] as const).map((option) => <button key={option} type="button" aria-pressed={view === option} onClick={() => setView(option)} className={cn("h-9 rounded-[9px] text-[13.5px] font-semibold", view === option ? "bg-raised text-ink" : "text-muted")}>{option === "corners" ? "Corners" : "Result"}</button>)}
              </div>

              <div className="grid min-h-0 flex-1 md:grid-cols-2">
                <div className={cn("mat min-h-0 p-7 md:p-10", view !== "corners" && "hidden md:block")}><CornerEditor page={page} onChange={(corners) => { setMissed(false); setCorners(page.id, corners); }} /></div>
                <div className={cn("min-h-0 bg-well p-7 md:p-10", view !== "result" && "hidden md:block")}><Result page={page} /></div>
              </div>

              <footer className="shrink-0 border-t bg-raised px-3 pt-2 pb-3 md:flex md:items-center md:justify-between md:px-5 md:py-3">
                <div className="flex justify-between md:justify-start md:gap-1">
                  <button type="button" className={tool} onClick={() => void detect(page)}><ScanSearch strokeWidth={1.75} />Find page</button>
                  <button type="button" className={tool} onClick={() => setCorners(page.id, inset(1, 1, 0))}><Maximize strokeWidth={1.75} />Whole photo</button>
                  <button type="button" className={tool} onClick={() => rotate(page.id)}><RotateCw strokeWidth={1.75} />Rotate</button>
                </div>
                <p role="status" className={cn("text-center text-[13px] text-muted", !missed && "sr-only")}>{missed ? "No page stands out from the background. Drag the corners by hand." : ""}</p>
                <div role="group" aria-label="Filter" className="mt-2 grid grid-cols-4 gap-1.5 md:mt-0 md:flex">
                  {FILTERS.map((filter) => <button key={filter.value} type="button" aria-pressed={page.filter === filter.value} title={filter.hint} onClick={() => setFilter(page.id, filter.value)} className={cn("h-11 rounded-xl border px-1 text-[12.5px] font-semibold transition-colors md:px-4 md:text-[13.5px]", page.filter === filter.value ? "border-coral bg-coral text-on-coral" : "text-muted hover:border-line-strong hover:text-ink")}>{filter.label}</button>)}
                </div>
              </footer>
            </>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
