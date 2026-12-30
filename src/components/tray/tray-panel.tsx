"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { ToolIcon } from "@/components/tool-icon";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { formatBytes, plural } from "@/lib/format";
import { toolsFor } from "@/lib/tools";
import { useTray } from "@/stores/tray";
import { FileList } from "./file-list";
import { FilePicker } from "./file-picker";

export function TrayPanel() {
  const { files, sheetOpen, setSheetOpen, clear } = useTray();
  const size = files.reduce((sum, entry) => sum + entry.file.size, 0);
  const tools = toolsFor(files.map((entry) => entry.kind));
  return (
    <Panel open={sheetOpen} onOpenChange={setSheetOpen} title="Your files" description={files.length > 0 ? `${plural(files.length, "file")}, ${formatBytes(size)}. Closing the tab clears them.` : "Files you add wait here while you move between tools."}>
      {files.length > 0 ? <FileList files={files} className="mt-1" /> : null}
      <div className="mt-4 flex gap-2">
        <FilePicker>{(open) => <Button variant={files.length > 0 ? "secondary" : "primary"} className="flex-1" onClick={open}><Plus /> Add files</Button>}</FilePicker>
        {files.length > 0 ? <Button variant="ghost" onClick={clear}>Clear all</Button> : null}
      </div>
      {tools.length > 0 ? (
        <div className="mt-7">
          <p className="mb-1 text-[13px] text-muted">Open them in</p>
          <ul>
            {tools.map((tool) => (
              <li key={tool.slug}>
                <Link href={`/tools/${tool.slug}`} onClick={() => setSheetOpen(false)} className="-mx-3 flex min-h-12 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors hover:bg-raised-2">
                  <ToolIcon slug={tool.slug} className="size-[18px] text-muted" />
                  {tool.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Panel>
  );
}
