"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cloud } from "@/lib/supabase";
import { useAccount } from "@/stores/account";

/** The end of a link from an email, or of a sign-in with Google. The code in the address works once, in this browser only. */
export function Callback() {
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  const router = useRouter();
  const refresh = useAccount((state) => state.refresh);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const query = new URLSearchParams(location.search);
    const code = query.get("code");
    const finish = async () => {
      if (!code) throw new Error("No code");
      const { error } = await (await cloud()).auth.exchangeCodeForSession(code);
      if (error) throw error;
      await refresh();
      router.replace(query.get("next") === "password" ? "/account?view=password" : "/account");
    };
    finish().catch(() => setFailed(true));
  }, [refresh, router]);

  return (
    <div className="grid min-h-[60dvh] place-items-center text-center" role="status">
      {failed ? (
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.03em]">This link no longer works</h1>
          <p className="mx-auto mt-3 max-w-[44ch] text-muted">It may be old, or it was opened in a different browser from the one that asked for it. If you just confirmed your email, sign in.</p>
          <Button asChild variant="primary" className="mt-6"><Link href="/account">Go to sign in</Link></Button>
        </div>
      ) : (
        <p className="text-muted">Signing you in…</p>
      )}
    </div>
  );
}
