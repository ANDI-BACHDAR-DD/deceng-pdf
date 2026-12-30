"use client";

import Link from "next/link";
import { cloudConfigured } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useAccount } from "@/stores/account";

export function AccountLink({ active }: { active: boolean }) {
  const { status, email, profile } = useAccount();
  const signedIn = status === "signed-in";
  const name = signedIn ? profile?.full_name || email || "Signed in" : "Guest";
  return (
    <Link href="/account" aria-current={active ? "page" : undefined} className={cn("flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-raised-2", active && "bg-raised-2")}>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold", signedIn ? "bg-[#4f46e5] text-white" : "bg-raised-2 text-muted")} aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-medium">{name}</span>
        <span className="block truncate text-xs text-faint">{signedIn ? "Presets are synced" : cloudConfigured ? "Sign in to sync presets" : "Files stay on this device"}</span>
      </span>
    </Link>
  );
}
