"use client";

import { motion } from "framer-motion";
import { Eye, EyeOff, LockKeyhole, LockKeyholeOpen, Plus } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format";
import { isEncrypted, openPdf } from "@/lib/pdf/document";
import { asPdf, bytesOf, edit, EditError } from "@/lib/pdf/edit";
import { passwordStrength } from "@/lib/pdf/lock";
import { baseName, safeName, save } from "@/lib/save";
import { cn, SPRING } from "@/lib/utils";
import { useAccount } from "@/stores/account";
import { useTray, type TrayFile } from "@/stores/tray";
import { ExportPanel, type ExportState } from "../export-panel";
import { FileName } from "../file-name";
import { PdfChooser, PdfHeading, PdfSelect } from "../pdf/open-pdf";
import { ToolLayout } from "../tool-layout";

type Kind = { status: "opening" } | { status: "damaged" } | { status: "open"; pages: number } | { status: "locked" } | { status: "limited"; pages: number };

function useKind(file: File): Kind {
  const [kind, setKind] = useState<Kind>({ status: "opening" });
  useEffect(() => {
    let current = true;
    void (async () => {
      const opened = await openPdf(file);
      if (!opened.ok) return current && setKind({ status: opened.reason === "damaged" ? "damaged" : "locked" });
      const encrypted = await isEncrypted(opened.pdf);
      const pages = opened.pdf.numPages;
      void opened.pdf.loadingTask.destroy();
      if (current) setKind({ status: encrypted ? "limited" : "open", pages });
    })().catch(() => current && setKind({ status: "damaged" }));
    return () => {
      current = false;
    };
  }, [file]);
  return kind;
}

function PasswordField({ label, value, onChange, shown, onShown, autoComplete }: { label: string; value: string; onChange: (value: string) => void; shown: boolean; onShown?: (shown: boolean) => void; autoComplete: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[13px] font-medium text-muted">{label}</label>
      <div className="flex h-12 items-center rounded-[14px] border border-line-strong bg-canvas focus-within:border-indigo focus-within:outline-2 focus-within:outline-indigo/50">
        <input id={id} type={shown ? "text" : "password"} value={value} maxLength={120} autoComplete={autoComplete} spellCheck={false} onChange={(event) => onChange(event.target.value)} className="h-full min-w-0 flex-1 bg-transparent pl-3.5 text-base outline-none sm:text-[15px]" />
        {onShown ? <button type="button" aria-label={shown ? "Hide the password" : "Show the password"} onClick={() => onShown(!shown)} className="grid size-11 place-items-center text-faint hover:text-ink">{shown ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}</button> : null}
      </div>
    </div>
  );
}

const STRENGTH = {
  weak: { share: 0.3, color: "bg-coral", text: "Easy to guess. Use several words, or 12 characters and more." },
  fair: { share: 0.65, color: "bg-[#f59e0b]", text: "Good enough for everyday papers." },
  strong: { share: 1, color: "bg-emerald", text: "Hard to break." },
} as const;

function Padlock({ closed }: { closed: boolean }) {
  return (
    <svg viewBox="-4 -16 72 94" className="h-[150px] w-auto" aria-hidden="true">
      <motion.path d="M16 36V22a16 16 0 0 1 32 0v14" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" className="text-muted" initial={false} animate={{ y: closed ? 0 : -13 }} transition={SPRING} />
      <rect x="4" y="33" width="56" height="42" rx="11" fill="#6366f1" />
      <circle cx="32" cy="51" r="5" fill="#fff" />
      <path d="M32 53v9" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

function Locker({ entry, others, onPick }: { entry: TrayFile; others: readonly TrayFile[]; onPick: (id: string) => void }) {
  const { file } = entry;
  const kind = useKind(file);
  const dragging = useTray((state) => state.dragging);
  const { add } = useTray();
  const log = useAccount((state) => state.log);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [shown, setShown] = useState(false);
  const unlocking = kind.status === "locked" || kind.status === "limited";
  const [name, setName] = useState<string | null>(null);
  const suggested = `${baseName(file.name)} ${unlocking ? "open" : "locked"}`;
  const [state, setState] = useState<ExportState>({ status: "idle" });
  const strength = passwordStrength(password);
  const matches = password === again || shown;
  const done = state.status === "done";

  function change(set: (value: string) => void) {
    return (value: string) => {
      set(value);
      setState((old) => (old.status === "working" ? old : { status: "idle" }));
    };
  }

  async function run() {
    setState({ status: "working", done: 0, total: 0, label: unlocking ? "Unlocking" : "Locking" });
    try {
      const blob = asPdf(await edit(unlocking ? "unlock" : "lock", { file: await bytesOf(file), password }));
      const fileName = `${safeName(name ?? suggested, "document")}.pdf`;
      save(blob, fileName);
      const pages = "pages" in kind ? plural(kind.pages, "page") : "Opens without a password";
      setState({ status: "done", blob, name: fileName, detail: unlocking ? pages : `${pages}, AES-256` });
      void log("PROTECT_PDF", 1, file.size, blob.size);
    } catch (problem) {
      setState({ status: "failed", message: problem instanceof EditError ? problem.message : "The PDF wasn't made. Try again." });
    }
  }

  const ready = kind.status === "open" ? password.length > 0 && matches && (shown || again.length > 0) : unlocking && password.length > 0;
  const heading = { opening: "Opening the PDF…", damaged: "This PDF is damaged and can't be opened", open: "This PDF is open to everyone", locked: "This PDF is locked", limited: "This PDF opens, but forbids changes" }[kind.status];
  const help = { opening: "", damaged: "Try to get a new copy of it.", open: "Give it a password before it goes out by email or WhatsApp.", locked: "Enter its password to save an open copy.", limited: "Its author has set limits, for example on printing or copying. The owner password lifts them." }[kind.status];

  return (
    <ToolLayout
      dragging={dragging}
      empty={kind.status === "damaged"}
      settings={
        <form
          className="space-y-5"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (ready) void run();
          }}
        >
          <PdfSelect entry={entry} others={others} onPick={onPick} />
          <PasswordField label={kind.status === "limited" ? "Owner password" : "Password"} value={password} onChange={change(setPassword)} shown={shown} onShown={setShown} autoComplete={unlocking ? "off" : "new-password"} />
          {!unlocking ? (
            <>
              {password ? (
                <div role="status">
                  <div className="h-1.5 overflow-hidden rounded-full bg-raised-2"><motion.div className={cn("h-full rounded-full", STRENGTH[strength].color)} initial={false} animate={{ width: `${STRENGTH[strength].share * 100}%` }} transition={SPRING} /></div>
                  <p className="mt-2 text-xs text-muted">{STRENGTH[strength].text}</p>
                </div>
              ) : null}
              {!shown ? <PasswordField label="Password again" value={again} onChange={change(setAgain)} shown={false} autoComplete="new-password" /> : null}
              {again && !matches ? <p role="alert" className="text-[13px] font-medium text-coral-ink">The two passwords are different.</p> : null}
              <p className="text-xs leading-relaxed text-faint">Nobody can recover a lost password, this app included. Send it separately from the file.</p>
            </>
          ) : null}
          <FileName value={name ?? suggested} onChange={setName} ending=".pdf" />
          <button type="submit" hidden />
        </form>
      }
      action={
        <ExportPanel
          action={unlocking ? "Save an open copy" : "Lock and save"}
          state={state}
          disabled={!ready}
          onRun={() => void run()}
          more={done && unlocking ? <Button size="sm" className="flex-1" onClick={() => void add([new File([state.blob], state.name, { type: "application/pdf" })])}><Plus /> Add to files</Button> : null}
        />
      }
    >
      <PdfHeading entry={entry} />
      <div className="grid min-h-[380px] place-items-center text-center">
        <div>
          <div className="grid place-items-center"><Padlock closed={unlocking ? !done : done} /></div>
          <p className="mt-6 flex items-center justify-center gap-2 text-xl font-semibold tracking-[-0.02em]">{done ? (unlocking ? <LockKeyholeOpen className="size-5 text-emerald-ink" /> : <LockKeyhole className="size-5 text-emerald-ink" />) : null}{done ? (unlocking ? "The copy is open" : "The copy is locked") : heading}</p>
          <p className="mx-auto mt-2 max-w-[44ch] text-[15px] leading-relaxed text-muted">{done ? (unlocking ? "Your original is unchanged and still locked." : "Your original is unchanged and still open.") : help}</p>
        </div>
      </div>
    </ToolLayout>
  );
}

export default function ProtectTool() {
  return <PdfChooser slug="protect">{(entry, others, pick) => <Locker key={entry.id} entry={entry} others={others} onPick={pick} />}</PdfChooser>;
}
