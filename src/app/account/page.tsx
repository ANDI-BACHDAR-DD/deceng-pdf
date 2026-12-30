import type { Metadata } from "next";
import { AccountView } from "@/components/account/account-view";

export const metadata: Metadata = { title: "Account", description: "Optional sign-in for signatures and watermark templates." };

export default function AccountPage() {
  return <AccountView />;
}
