import { LockKeyhole } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export function LockedHint({ name, limited }: { name?: string; limited?: boolean }) {
  return (
    <div className="mx-auto mt-14 mb-8 max-w-[380px] rounded-[22px] border bg-raised p-6 text-center">
      <LockKeyhole className="mx-auto size-6 text-indigo-ink" strokeWidth={1.75} aria-hidden="true" />
      <p className="mt-3 text-lg font-semibold tracking-[-0.02em] break-words">{name ? `${name} is locked` : "This PDF is locked"}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted">{limited ? "Its author has forbidden changes. With the owner password, you can make an open copy." : "Make an open copy with its password first. Then you can work on that copy."}</p>
      <Button asChild variant="primary" className="mt-5"><Link href="/tools/protect">Unlock it</Link></Button>
    </div>
  );
}
