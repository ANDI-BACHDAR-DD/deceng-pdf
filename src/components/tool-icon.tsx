import { FileImage, FileLock2, Images, LayoutGrid, ScanLine, ScanSearch, Shrink, Signature, Table2, type LucideIcon } from "lucide-react";
import type { ToolSlug } from "@/lib/tools";

const ICONS: Record<ToolSlug, LucideIcon> = {
  scan: ScanLine,
  "images-to-pdf": Images,
  "spreadsheet-to-pdf": Table2,
  compress: Shrink,
  organize: LayoutGrid,
  "pdf-to-images": FileImage,
  "sign-watermark": Signature,
  inspect: ScanSearch,
  protect: FileLock2,
};

export function ToolIcon({ slug, className }: { slug: ToolSlug; className?: string }) {
  const Icon = ICONS[slug];
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
}
