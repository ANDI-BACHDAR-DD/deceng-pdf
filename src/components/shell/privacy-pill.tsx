"use client";

import { ShieldCheck } from "lucide-react";
import { Popover } from "radix-ui";
import { useSyncExternalStore, type ReactNode } from "react";
import { formatBytes, plural } from "@/lib/format";
import { cloudConfigured } from "@/lib/supabase";
import { outbound, type OutboundStats } from "@/lib/upload-guard";
import { useTray } from "@/stores/tray";
import { useUi } from "@/stores/ui";

const EMPTY: OutboundStats = { requests: 0, bytes: 0, blocked: 0 };

function useOnline(): boolean {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener("online", listener);
      window.addEventListener("offline", listener);
      return () => {
        window.removeEventListener("online", listener);
        window.removeEventListener("offline", listener);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-2.5">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="text-right font-mono text-[13px] tabular-nums">{children}</dd>
    </div>
  );
}

/** Opens onto measured numbers: what this tab holds, and what it has sent. */
export function PrivacyPill() {
  const sent = useSyncExternalStore(outbound.subscribe, outbound.get, () => EMPTY);
  const files = useTray((state) => state.files);
  const offlineReady = useUi((state) => state.offlineReady);
  const online = useOnline();
  const held = files.reduce((sum, entry) => sum + entry.file.size, 0);

  return (
    <Popover.Root>
      <Popover.Trigger className="group flex h-9 items-center gap-2 rounded-full border border-emerald/30 bg-emerald/10 pr-3.5 pl-2.5 text-[12.5px] font-medium text-emerald-ink transition-colors hover:border-emerald/60 data-[state=open]:border-emerald/60">
        <ShieldCheck className="size-4" strokeWidth={2} aria-hidden="true" />
        <span className="xl:hidden">Zero files uploaded</span>
        <span className="hidden xl:inline">100% Local Browser Processing • Zero Files Uploaded</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} className="z-50 w-[min(360px,calc(100vw-24px))] rounded-[20px] bg-raised p-5 text-ink shadow-float outline-none">
          <p className="text-base font-semibold tracking-[-0.01em]">Your files stay in this tab</p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">Documents are opened and changed in the memory of your browser. This page refuses any request that carries a file.</p>
          <dl className="mt-3 divide-y divide-line border-y">
            <Row label="Files open now">{files.length === 0 ? "none" : `${plural(files.length, "file")}, ${formatBytes(held)}`}</Row>
            <Row label="Files uploaded"><span className="text-emerald-ink">0</span></Row>
            <Row label={cloudConfigured ? "Text sent to your account" : "Data sent"}>{formatBytes(sent.bytes)}</Row>
            {sent.blocked > 0 ? <Row label="Requests refused">{sent.blocked}</Row> : null}
            <Row label="Works offline">{offlineReady ? (online ? "ready" : "offline now") : "not yet"}</Row>
          </dl>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">Check it yourself: switch to airplane mode, and the studio still opens.</p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
