"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { formatBytes } from "@/lib/format";
import { cloud, cloudConfigured } from "@/lib/supabase";
import { useAccount } from "@/stores/account";
import { AuthForm, explain } from "./auth-form";

function NewPassword({ onDone }: { onDone: () => void }) {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    setBusy(true);
    try {
      const { error } = await (await cloud()).auth.updateUser({ password });
      if (error) setMessage(explain(error.message));
      else onDone();
    } catch {
      setMessage(explain("network"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <h2 className="text-xl font-semibold tracking-[-0.02em]">Choose a new password</h2>
      <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={8} hint="At least 8 characters" required />
      {message ? <p role="alert" className="text-sm font-medium text-coral-ink">{message}</p> : null}
      <Button type="submit" variant="primary" size="lg" disabled={busy}>Save password</Button>
    </form>
  );
}

function Profile() {
  const { email, profile, totals, syncError, rename, signOut, refresh } = useAccount();
  const [status, setStatus] = useState<string | null>(null);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await rename(String(new FormData(event.currentTarget).get("name") ?? "").trim());
      setStatus("Name saved");
    } catch (problem) {
      setStatus(problem instanceof Error ? problem.message : "The name wasn't saved.");
    }
  }
  return (
    <div>
      <p className="text-sm text-muted">Signed in as</p>
      <p className="mt-0.5 text-lg font-semibold break-all">{email}</p>
      {syncError ? (
        <div className="mt-6 rounded-2xl bg-raised-2 p-4 text-sm leading-relaxed">
          Your presets couldn&apos;t be loaded. The tools work without them.
          <Button size="sm" className="mt-3 flex" onClick={() => void refresh()}>Try again</Button>
        </div>
      ) : (
        <>
          <form key={profile?.full_name ?? ""} onSubmit={(event) => void save(event)} className="mt-6 flex items-end gap-2">
            <div className="flex-1"><Field label="Name" name="name" defaultValue={profile?.full_name ?? ""} maxLength={120} autoComplete="name" /></div>
            <Button type="submit" size="lg">Save</Button>
          </form>
          <p role="status" className="mt-2 min-h-5 text-[13px] text-muted">{status}</p>
          <dl className="mt-4 divide-y border-y text-[15px]">
            {[
              ["Saved signatures", String(totals?.signatures ?? 0)],
              ["Watermark templates", String(totals?.watermarks ?? 0)],
              ["Files processed", (totals?.files ?? 0).toLocaleString("en-US")],
              ["Storage saved by compressing", formatBytes(totals?.saved_bytes ?? 0)],
            ].map(([label, value]) => <div key={label} className="flex justify-between gap-4 py-3.5"><dt className="text-muted">{label}</dt><dd className="font-mono tabular-nums">{value}</dd></div>)}
          </dl>
        </>
      )}
      <Button className="mt-6" onClick={() => void signOut()}>Sign out</Button>
    </div>
  );
}

export function AccountView() {
  const status = useAccount((state) => state.status);
  const [choosePassword, setChoosePassword] = useState(false);
  useEffect(() => setChoosePassword(new URLSearchParams(location.search).get("view") === "password"), []);

  return (
    <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-8 pt-3 md:pt-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_440px] xl:gap-16">
      <div>
        <h1 className="text-[32px] leading-[1.05] font-bold tracking-[-0.04em] md:text-[46px]">{status === "signed-in" ? "Your account" : "You don't need an account"}</h1>
        <p className="mt-4 max-w-[52ch] text-[15px] leading-relaxed text-muted md:text-base">Every tool works as a guest. An account only carries small presets between your devices.</p>
        <dl className="mt-8 max-w-[520px] divide-y border-y text-[15px]">
          <div className="grid gap-1 py-4 sm:grid-cols-[150px_1fr]"><dt className="font-semibold">Kept in an account</dt><dd className="text-muted">Signatures you draw, watermark texts, and counts of what the tools did</dd></div>
          <div className="grid gap-1 py-4 sm:grid-cols-[150px_1fr]"><dt className="font-semibold">Never kept</dt><dd className="text-muted">Documents, photos, spreadsheets, and their names</dd></div>
        </dl>
      </div>
      <section aria-label="Account" className="self-start rounded-[28px] border bg-raised p-5 sm:p-7">
        {!cloudConfigured ? (
          <div>
            <h2 className="text-xl font-semibold tracking-[-0.02em]">Accounts aren&apos;t connected yet</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">This site runs in guest mode. Your presets will be kept once sign-in is switched on.</p>
          </div>
        ) : status === "loading" ? (
          <p role="status" className="py-10 text-center text-sm text-muted">Opening your account…</p>
        ) : status === "guest" ? (
          <AuthForm />
        ) : choosePassword ? (
          <NewPassword onDone={() => { setChoosePassword(false); history.replaceState(null, "", "/account"); }} />
        ) : (
          <Profile />
        )}
      </section>
    </div>
  );
}
