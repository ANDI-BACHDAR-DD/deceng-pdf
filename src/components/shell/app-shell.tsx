"use client";

import { MotionConfig } from "framer-motion";
import { Files, House, Info, LayoutGrid, ScanLine, Search, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { ToolIcon } from "@/components/tool-icon";
import { Notice } from "@/components/tray/notice";
import { TrayPanel } from "@/components/tray/tray-panel";
import { plural } from "@/lib/format";
import { TOOL_GROUPS, TOOLS } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { useTray } from "@/stores/tray";
import { useUi } from "@/stores/ui";
import { AccountLink } from "./account-link";
import { CommandMenu } from "./command-menu";
import { InstallButton } from "./install";
import { PrivacyPill } from "./privacy-pill";
import { Runtime } from "./runtime";
import { ThemeToggle } from "./theme-toggle";

function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-lg text-[16px] font-bold tracking-[-0.025em]">
      <Logo className="size-7" />
      Deceng PDF
    </Link>
  );
}

function Sidebar({ path }: { path: string }) {
  const item = "flex h-9 items-center gap-3 rounded-[10px] px-2.5 text-[13.5px] font-medium transition-colors";
  const look = (active: boolean) => (active ? "bg-raised-2 text-ink [&_svg]:text-coral-ink" : "text-muted hover:bg-raised-2/70 hover:text-ink");
  return (
    <aside className="sticky top-0 hidden h-dvh w-[244px] shrink-0 flex-col border-r lg:flex">
      <div className="flex h-[68px] items-center px-5"><Wordmark /></div>
      <nav aria-label="Tools" className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4">
        <Link href="/" aria-current={path === "/" ? "page" : undefined} className={cn(item, look(path === "/"))}><House className="size-[17px]" strokeWidth={1.75} />Studio</Link>
        {TOOL_GROUPS.map((group) => (
          <div key={group} className="mt-5">
            <p className="px-2.5 pb-1.5 text-xs text-faint">{group}</p>
            {TOOLS.filter((tool) => tool.group === group).map((tool) => {
              const href = `/tools/${tool.slug}`;
              return (
                <Link key={tool.slug} href={href} aria-current={path === href ? "page" : undefined} className={cn(item, look(path === href))}>
                  <ToolIcon slug={tool.slug} className="size-[17px]" />
                  {tool.name}
                </Link>
              );
            })}
          </div>
        ))}
        <Link href="/#about" className={cn(item, look(false), "mt-5")}><Info className="size-[17px]" strokeWidth={1.75} />About the maker</Link>
      </nav>
      <div className="space-y-2 border-t p-3">
        <InstallButton className="w-full" />
        <AccountLink active={path === "/account"} />
      </div>
    </aside>
  );
}

const never = () => () => undefined;

function Header() {
  const mac = useSyncExternalStore(never, () => /Mac|iPhone|iPad/.test(navigator.userAgent), () => false);
  const count = useTray((state) => state.files.length);
  const openTray = useTray((state) => state.setSheetOpen);
  const openCommand = useUi((state) => state.setCommandOpen);
  return (
    <header className="sticky top-0 z-30 flex h-[60px] items-center gap-2 bg-canvas/85 px-4 backdrop-blur-xl lg:h-[68px] lg:px-8">
      <div className="lg:hidden"><Link href="/" aria-label="Deceng PDF, studio" className="block rounded-lg"><Logo className="size-8" /></Link></div>
      <button type="button" onClick={() => openCommand(true)} className="hidden h-10 w-[280px] items-center gap-2.5 rounded-xl border bg-raised px-3 text-[13.5px] text-faint transition-colors hover:border-line-strong hover:text-muted lg:flex">
        <Search className="size-4" strokeWidth={1.75} aria-hidden="true" />
        Find a tool
        <kbd className="ml-auto rounded-md border px-1.5 py-0.5 font-mono text-[11px]">{mac ? "⌘ K" : "Ctrl K"}</kbd>
      </button>
      <div className="ml-auto flex items-center gap-1.5 lg:gap-2">
        {count > 0 ? (
          <button type="button" onClick={() => openTray(true)} className="hidden h-9 items-center gap-2 rounded-full border border-line-strong px-3.5 text-[12.5px] font-medium transition-colors hover:bg-raised-2 lg:flex">
            <Files className="size-4 text-muted" strokeWidth={1.75} aria-hidden="true" />
            {plural(count, "file")}
          </button>
        ) : null}
        <PrivacyPill />
        <ThemeToggle />
      </div>
    </header>
  );
}

/** For one hand: everything within reach of a thumb, the camera in the middle. */
function Dock({ path }: { path: string }) {
  const count = useTray((state) => state.files.length);
  const trayOpen = useTray((state) => state.sheetOpen);
  const openTray = useTray((state) => state.setSheetOpen);
  const openCommand = useUi((state) => state.setCommandOpen);
  const item = "relative flex h-14 flex-1 flex-col items-center justify-center gap-1 rounded-2xl text-[11px] font-medium text-muted transition-colors active:bg-raised-2 aria-[current=page]:text-ink [&_svg]:size-[21px]";
  return (
    <nav aria-label="Main" className="fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-[460px] items-center rounded-[26px] bg-raised/[0.97] p-1.5 shadow-float backdrop-blur-xl lg:hidden">
      <Link href="/" className={item} aria-current={path === "/" ? "page" : undefined}><House strokeWidth={1.75} />Studio</Link>
      <button type="button" className={item} onClick={() => openCommand(true)}><LayoutGrid strokeWidth={1.75} />Tools</button>
      <Link href="/tools/scan" aria-label="Scan with the camera" aria-current={path === "/tools/scan" ? "page" : undefined} className="mx-1.5 grid size-14 shrink-0 place-items-center rounded-[20px] bg-coral text-on-coral transition-transform active:scale-95"><ScanLine className="size-6" strokeWidth={2} /></Link>
      <button type="button" className={item} onClick={() => openTray(true)} aria-expanded={trayOpen}>
        <span className="relative"><Files strokeWidth={1.75} />{count > 0 ? <span className="absolute -top-1.5 -right-2.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-ink px-1 font-mono text-[10px] font-bold text-canvas">{count}</span> : null}</span>
        Files
      </button>
      <Link href="/account" className={item} aria-current={path === "/account" ? "page" : undefined}><UserRound strokeWidth={1.75} />Account</Link>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <MotionConfig reducedMotion="user">
      <Runtime />
      <a href="#content" className="sr-only z-[70] rounded-xl bg-ink px-4 py-2 text-canvas focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <div className="flex min-h-dvh">
        <Sidebar path={path} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header />
          <main id="content" className="flex-1 px-4 pb-[calc(112px+env(safe-area-inset-bottom))] lg:px-8 lg:pb-12">{children}</main>
        </div>
      </div>
      <Dock path={path} />
      <TrayPanel />
      <CommandMenu />
      <Notice />
    </MotionConfig>
  );
}
