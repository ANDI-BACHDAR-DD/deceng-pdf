import type { Metadata } from "next";
import { Callback } from "@/components/account/callback";

export const metadata: Metadata = { title: "Signing in", robots: { index: false }, referrer: "no-referrer" };

export default function CallbackPage() {
  return <Callback />;
}
