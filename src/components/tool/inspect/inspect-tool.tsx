"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Info, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { formatBytes, plural } from "@/lib/format";
import { asPdf, bytesOf, edit } from "@/lib/pdf/edit";
import type { Inspection } from "@/lib/pdf/metadata";
import { baseName, safeName, save } from "@/lib/save";
import { cn, SPRING } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useTray, type TrayFile } from "@/stores/tray";
import { ExportPanel, type ExportState } from "../export-panel";
import { FileName } from "../file-name";
import { LockedHint } from "../pdf/locked-hint";
import { PdfChooser, PdfHeading, PdfSelect } from "../pdf/open-pdf";
import { PagePicture } from "../pdf/page-picture";
import { useEditable } from "../pdf/use-editable";
import { ToolLayout } from "../tool-layout";

function Inspector({ entry, others, onPick }: { entry: TrayFile; others: readonly TrayFile[]; onPick: (id: string) => void }) {
  const { file } = entry;
  const opened = useEditable(file);
  const pdf = opened.status === "ready" ? opened.pdf : null;
  const dragging = useTray((state) => state.dragging);
  const log = useAccount((state) => state.log);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [name, setName] = useState(`${baseName(file.name)} clean`);
  const [state, setState] = useState<ExportState>({ status: "idle" });
  const cleaned = state.status === "done";

  useEffect(() => {
    if (!pdf) return;
    let current = true;
    void bytesOf(file).then((bytes) => edit("inspect", { file: bytes })).then(
      (result) => current && setInspection(result),
      (problem: unknown) => current && setState({ status: "failed", message: problem instanceof Error ? problem.message : "This PDF can't be read." }),
    );
    return () => {
      current = false;
    };
  }, [pdf, file]);

  async function run() {
    setState({ status: "working", done: 0, total: 0, label: "Cleaning" });
    try {
      const { bytes, left } = await edit("clean", { file: await bytesOf(file) });
      if (left.length > 0) throw new Error(`Some data could not be removed: ${left.map((item) => item.label).join(", ")}. The file wasn't saved.`);
      const blob = asPdf(bytes);
      const fileName = `${safeName(name, "document")}.pdf`;
      save(blob, fileName);
      setState({ status: "done", blob, name: fileName, detail: "Checked again, nothing left" });
      void log("CLEAN_METADATA", 1, file.size, blob.size);
    } catch (problem) {
      setState({ status: "failed", message: problem instanceof Error ? problem.message : "The PDF wasn't cleaned. Try again." });
    }
  }

  const findings = inspection?.findings ?? [];
  const personal = findings.filter((finding) => finding.personal).length;
  return (
    <ToolLayout
      dragging={dragging}
      empty={!pdf}
      settings={
        <>
          <PdfSelect entry={entry} others={others} onPick={onPick} />
          <div>
            <p className="text-[13px] font-medium text-muted">What goes</p>
            <p className="mt-1.5 text-sm leading-relaxed">Author, title, dates and software. The hidden second copy of them. Names in comments. Place, time and camera in photos. Leftovers of earlier versions.</p>
          </div>
          <div>
            <p className="text-[13px] font-medium text-muted">What stays</p>
            <p className="mt-1.5 text-sm leading-relaxed">Everything you see on the pages, with links, forms and the text of comments.</p>
          </div>
          <FileName value={name} onChange={setName} ending=".pdf" />
          {inspection?.signed ? <p className="flex gap-2.5 text-xs leading-relaxed text-muted"><Info className="mt-px size-4 shrink-0" aria-hidden="true" />This PDF carries a digital signature. It won&apos;t be valid in the clean copy.</p> : null}
        </>
      }
      action={<ExportPanel action={findings.length > 0 ? `Remove all ${findings.length} and save` : "Save a clean copy"} state={state} disabled={!inspection} onRun={() => void run()} />}
    >
      <PdfHeading entry={entry} />
      {opened.status === "opening" ? <p role="status" className="mt-24 text-center text-sm text-muted">Opening the PDF…</p> : null}
      {opened.status === "damaged" ? <p role="alert" className="mt-24 text-center text-sm text-muted">This PDF is damaged and can&apos;t be opened.</p> : null}
      {opened.status === "locked" ? <LockedHint limited={opened.limited} /> : null}
      {pdf ? (
        <div className="grid gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
          <div className="mx-auto aspect-[210/297] w-[150px] md:w-full"><PagePicture pdf={pdf} number={1} detail={560} /></div>
          <div className="rounded-[20px] border bg-raised p-5 md:p-6">
            {!inspection ? <p role="status" className="text-sm text-muted">Looking for hidden data…</p> : findings.length === 0 ? (
              <div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-ink" aria-hidden="true" /><div><p className="font-semibold">Nothing hidden was found</p><p className="mt-1 text-sm text-muted">This PDF says nothing about you or your device.</p></div></div>
            ) : (
              <>
                <p className="text-lg font-semibold tracking-[-0.02em]">{cleaned ? "All of this is gone from the copy" : personal > 0 ? `${plural(personal, "detail")} could lead to a person or place` : `${plural(findings.length, "hidden detail")} found`}</p>
                <p className="mt-0.5 text-[13px] text-muted">{plural(pdf.numPages, "page")}, <span className="font-mono">{formatBytes(file.size)}</span></p>
                <dl className="mt-4 divide-y border-t">
                  <AnimatePresence initial={false}>
                    {findings.map((finding, index) => (
                      <motion.div key={`${finding.label}-${index}`} className="grid gap-0.5 py-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
                        <dt className="flex items-center gap-2 text-sm text-muted">{finding.personal ? <UserRound className="size-4 shrink-0 text-coral-ink" aria-label="Personal" /> : null}{finding.label}</dt>
                        <dd className="relative w-fit max-w-full font-mono text-[13px] break-words">
                          <span className={cn("transition-opacity delay-300", cleaned && "opacity-0")}>{finding.value}</span>
                          <motion.span aria-hidden="true" className="absolute -inset-x-1 inset-y-0 origin-left rounded-[3px] bg-ink" initial={{ scaleX: 0 }} animate={{ scaleX: cleaned ? 1 : 0 }} transition={{ ...SPRING, delay: index * 0.05 }} />
                        </dd>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </dl>
              </>
            )}
          </div>
        </div>
      ) : null}
    </ToolLayout>
  );
}

export default function InspectTool() {
  return <PdfChooser slug="inspect">{(entry, others, pick) => <Inspector key={entry.id} entry={entry} others={others} onPick={pick} />}</PdfChooser>;
}
