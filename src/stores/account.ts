"use client";

import { create } from "zustand";
import type { Profile, ToolName, Totals } from "@/lib/database.types";
import { cloud, cloudConfigured, SESSION_KEY } from "@/lib/supabase";

export type AccountStatus = "guest" | "loading" | "signed-in";

interface AccountState {
  status: AccountStatus;
  email: string | null;
  profile: Profile | null;
  totals: Totals | null;
  /** Signed in, but the account data could not be read. The tools work all the same. */
  syncError: boolean;
  boot: () => Promise<void>;
  refresh: () => Promise<void>;
  rename: (fullName: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Counts for the account page. Four numbers and the name of the tool leave the device, and only for somebody who is signed in. */
  log: (tool: ToolName, files: number, originalBytes: number, outputBytes: number) => Promise<void>;
}

const GUEST = { status: "guest", email: null, profile: null, totals: null, syncError: false } as const;

export const useAccount = create<AccountState>((set, get) => ({
  ...GUEST,
  async boot() {
    if (!cloudConfigured) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(SESSION_KEY);
    } catch {
      return;
    }
    if (stored) await get().refresh();
  },
  async refresh() {
    if (get().status === "guest") set({ status: "loading" });
    try {
      const db = await cloud();
      const { data } = await db.auth.getSession();
      const user = data.session?.user;
      if (!user) return set({ ...GUEST });
      set({ status: "signed-in", email: user.email ?? null, syncError: false });

      const metadata: Record<string, unknown> = user.user_metadata;
      const name = typeof metadata.full_name === "string" ? metadata.full_name.slice(0, 120) : null;
      const made = await db
        .from("deceng_profiles")
        .upsert({ id: user.id, email: user.email ?? null, full_name: name }, { onConflict: "id", ignoreDuplicates: true });
      const [profile, totals] = await Promise.all([
        db.from("deceng_profiles").select("*").maybeSingle(),
        db.from("deceng_totals").select("*").maybeSingle(),
      ]);
      const failed = made.error ?? profile.error ?? totals.error;
      set({ profile: profile.data, totals: totals.data, syncError: failed !== null });
    } catch {
      set((state) => (state.email ? { syncError: true } : { ...GUEST }));
    }
  },
  async rename(fullName) {
    const profile = get().profile;
    if (!profile) throw new Error("Your profile hasn't loaded yet.");
    const db = await cloud();
    const { error } = await db.from("deceng_profiles").update({ full_name: fullName }).eq("id", profile.id);
    if (error) throw new Error("The name wasn't saved. Check your connection and try again.");
    set({ profile: { ...profile, full_name: fullName } });
  },
  async signOut() {
    const db = await cloud();
    // Local scope signs out this device, and works without a connection.
    await db.auth.signOut({ scope: "local" });
    set({ ...GUEST });
  },
  async log(tool, files, originalBytes, outputBytes) {
    if (get().status !== "signed-in") return;
    try {
      const db = await cloud();
      const { error } = await db.from("deceng_logs").insert({ tool_name: tool, file_count: files, original_bytes: originalBytes, output_bytes: outputBytes });
      if (error) return;
      const { data } = await db.from("deceng_totals").select("*").maybeSingle();
      if (data) set({ totals: data });
    } catch {
      // Without a connection the counts miss one entry. That is no reason to disturb the work.
    }
  },
}));
