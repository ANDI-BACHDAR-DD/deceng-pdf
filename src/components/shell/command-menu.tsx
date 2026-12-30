"use client";

import { Command } from "cmdk";
import { House, Info, Search, UserRound } from "lucide-react";
import { Dialog } from "radix-ui";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ToolIcon } from "@/components/tool-icon";
import { matchScore, TOOL_GROUPS, TOOLS } from "@/lib/tools";
import { useUi } from "@/stores/ui";

const ITEM =
  "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-[15px] outline-none data-[selected=true]:bg-raised-2 [&_svg]:size-[18px] [&_svg]:text-muted data-[selected=true]:[&_svg]:text-coral-ink";

export function CommandMenu() {
  const open = useUi((state) => state.commandOpen);
  const setOpen = useUi((state) => state.setCommandOpen);
  const router = useRouter();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen(!useUi.getState().commandOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  const go = (path: string) => {
    setOpen(false);
    router.push(path);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-x-3 top-3 z-50 mx-auto max-w-[560px] overflow-hidden rounded-[24px] bg-raised text-ink shadow-float outline-none sm:top-[14vh]">
          <Dialog.Title className="sr-only">Find a tool</Dialog.Title>
          <Command loop filter={matchScore}>
            <div className="flex items-center gap-3 border-b px-5">
              <Search className="size-5 shrink-0 text-faint" strokeWidth={1.75} aria-hidden="true" />
              <Command.Input placeholder="Compress, tanda tangan, xlsx…" className="h-15 w-full bg-transparent text-base outline-none placeholder:text-faint" />
            </div>
            <Command.List className="max-h-[min(460px,64dvh)] overflow-y-auto overscroll-contain p-2">
              <Command.Empty className="px-4 py-10 text-center text-sm text-muted">No tool goes by that name. Try what you want to do, such as “merge”.</Command.Empty>
              {TOOL_GROUPS.map((group) => (
                <Command.Group key={group} heading={group} className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-faint">
                  {TOOLS.filter((tool) => tool.group === group).map((tool) => (
                    <Command.Item key={tool.slug} value={tool.name} keywords={[...tool.keywords]} onSelect={() => go(`/tools/${tool.slug}`)} className={ITEM}>
                      <ToolIcon slug={tool.slug} />
                      <span className="shrink-0 font-medium">{tool.name}</span>
                      <span className="hidden truncate text-[13px] text-faint sm:block">{tool.summary}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
              <Command.Group heading="Go to" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-faint">
                <Command.Item value="Studio" keywords={["home", "beranda"]} onSelect={() => go("/")} className={ITEM}><House strokeWidth={1.75} />Studio</Command.Item>
                <Command.Item value="Account" keywords={["login", "sign in", "masuk", "akun"]} onSelect={() => go("/account")} className={ITEM}><UserRound strokeWidth={1.75} />Account</Command.Item>
                <Command.Item value="About the maker" keywords={["tentang", "pembuat", "portfolio", "portofolio", "linkedin", "contact", "kontak"]} onSelect={() => go("/#about")} className={ITEM}><Info strokeWidth={1.75} />About the maker</Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
