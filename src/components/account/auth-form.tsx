"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { cloud, googleEnabled } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";

type Mode = "sign-in" | "sign-up" | "reset";
const ACTION: Record<Mode, string> = { "sign-in": "Sign in", "sign-up": "Create account", reset: "Send reset link" };

/** Says what to do next. The raw messages of the account server are written for developers. */
export function explain(message: string): string {
  const text = message.toLowerCase();
  if (text.includes("invalid login")) return "That email and password don't match. Check both, or reset the password.";
  if (text.includes("not confirmed")) return "Confirm your email first. The link is in the message we sent you.";
  if (text.includes("already registered")) return "This email already has an account. Sign in instead.";
  if (text.includes("rate limit") || text.includes("security purposes")) return "Too many tries. Wait a minute, then try again.";
  if (text.includes("password")) return "Choose a longer password: at least 8 characters, with letters and numbers.";
  if (text.includes("fetch") || text.includes("network")) return "No connection to the account server. The tools work without it.";
  return "That didn't work. Try again in a moment.";
}

export function AuthForm() {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);
  const refresh = useAccount((state) => state.refresh);

  useEffect(() => {
    let current = true;
    void googleEnabled().then((enabled) => current && setGoogle(enabled));
    return () => {
      current = false;
    };
  }, []);

  function change(next: Mode) {
    setMode(next);
    setError(null);
    setSent(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    setError(null);
    try {
      const { auth } = await cloud();
      const callback = `${location.origin}/auth/callback`;
      if (mode === "sign-in") {
        const result = await auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
        await refresh();
      } else if (mode === "sign-up") {
        const name = String(form.get("name") ?? "").trim();
        const result = await auth.signUp({ email, password, options: { emailRedirectTo: callback, data: { full_name: name } } });
        if (result.error) throw result.error;
        if (result.data.session) await refresh();
        else setSent(`Open the link we sent to ${email} on this device to finish.`);
      } else {
        const result = await auth.resetPasswordForEmail(email, { redirectTo: `${callback}?next=password` });
        if (result.error) throw result.error;
        setSent(`If ${email} has an account, a reset link is on its way. Open it on this device.`);
      }
    } catch (problem) {
      setError(explain(problem instanceof Error ? problem.message : ""));
    } finally {
      setBusy(false);
    }
  }

  async function withGoogle() {
    setError(null);
    try {
      const { auth } = await cloud();
      const result = await auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/auth/callback` } });
      if (result.error) throw result.error;
    } catch (problem) {
      setError(explain(problem instanceof Error ? problem.message : ""));
    }
  }

  if (sent) {
    return (
      <div role="status">
        <h2 className="text-xl font-semibold tracking-[-0.02em]">Check your inbox</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">{sent}</p>
        <Button className="mt-6" onClick={() => change("sign-in")}>Back to sign in</Button>
      </div>
    );
  }

  return (
    <div>
      {mode === "reset" ? (
        <h2 className="text-xl font-semibold tracking-[-0.02em]">Reset your password</h2>
      ) : (
        <div role="group" aria-label="Sign in or create an account" className="grid grid-cols-2 rounded-xl bg-raised-2 p-1">
          {(["sign-in", "sign-up"] as const).map((option) => (
            <button key={option} type="button" aria-pressed={mode === option} onClick={() => change(option)} className={cn("h-10 rounded-[9px] text-sm font-semibold transition-colors", mode === option ? "bg-raised text-ink shadow-[0_1px_3px_rgb(0_0_0/0.25)]" : "text-muted hover:text-ink")}>{ACTION[option]}</button>
          ))}
        </div>
      )}
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
        {mode === "sign-up" ? <Field label="Name" name="name" autoComplete="name" maxLength={120} required /> : null}
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        {mode !== "reset" ? <Field label="Password" name="password" type="password" autoComplete={mode === "sign-up" ? "new-password" : "current-password"} minLength={mode === "sign-up" ? 8 : undefined} hint={mode === "sign-up" ? "At least 8 characters" : undefined} required /> : null}
        {error ? <p role="alert" className="text-sm font-medium text-coral-ink">{error}</p> : null}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>{busy ? "One moment…" : ACTION[mode]}</Button>
      </form>
      {google && mode !== "reset" ? <Button size="lg" className="mt-3 w-full" onClick={() => void withGoogle()}>Continue with Google</Button> : null}
      <button type="button" onClick={() => change(mode === "reset" ? "sign-in" : "reset")} className="mt-5 rounded text-sm text-muted underline-offset-4 hover:text-ink hover:underline">{mode === "reset" ? "Back to sign in" : "Forgot your password?"}</button>
    </div>
  );
}
