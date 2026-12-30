import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="grid min-h-[60dvh] place-items-center text-center">
      <div>
        <h1 className="text-3xl font-bold tracking-[-0.03em]">This page doesn&apos;t exist</h1>
        <p className="mt-3 text-muted">The address may be old, or a letter is missing.</p>
        <Button asChild variant="primary" className="mt-6"><Link href="/">Open the studio</Link></Button>
      </div>
    </div>
  );
}
