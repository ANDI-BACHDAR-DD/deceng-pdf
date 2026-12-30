import type { FileKind } from "./files";

export type ToolSlug =
  | "scan"
  | "images-to-pdf"
  | "spreadsheet-to-pdf"
  | "pdf-to-images"
  | "compress"
  | "organize"
  | "sign-watermark"
  | "inspect"
  | "protect";

export type ToolGroup = "Create" | "Edit" | "Protect";

export interface Tool {
  slug: ToolSlug;
  name: string;
  /** One line for lists. */
  summary: string;
  /** For the page of the tool. */
  description: string;
  group: ToolGroup;
  accepts: readonly FileKind[];
  /** What the finished tool offers, in the order of the work. */
  steps: readonly string[];
  /** Words people type to find it, Indonesian ones included. */
  keywords: readonly string[];
  /** The build phase that delivers the engine, and whether it is here. */
  phase: 2 | 3 | 4;
  ready: boolean;
}

export const TOOLS: readonly Tool[] = [
  {
    slug: "scan",
    name: "Scan to PDF",
    summary: "Photograph paper, straighten it, get a clean PDF",
    description: "Use the camera of your phone or laptop, drag the four corners onto the paper, and clean up shadows.",
    group: "Create",
    accepts: ["image"],
    steps: ["Capture one page or a whole stack", "Drag four corners to straighten", "Pick B&W crisp, magic color or grayscale", "Save as A4, Letter or fit to scan"],
    keywords: ["camera", "camscanner", "ktp", "kamera", "pindai", "foto", "dokumen", "deskew"],
    phase: 2,
    ready: true,
  },
  {
    slug: "images-to-pdf",
    name: "Images to PDF",
    summary: "Combine JPG, PNG and WebP into one PDF",
    description: "Put photos in order, turn the ones that lie sideways, and choose page size and margins.",
    group: "Create",
    accepts: ["image"],
    steps: ["Add as many images as you like", "Drag to reorder, rotate by 90°", "Choose A4, Letter or fit to image", "Set no, small or wide margins"],
    keywords: ["jpg", "png", "webp", "photo", "gambar", "foto", "gabung"],
    phase: 2,
    ready: true,
  },
  {
    slug: "spreadsheet-to-pdf",
    name: "Spreadsheet to PDF",
    summary: "Turn Excel and CSV into a neat table",
    description: "Pick a sheet, choose the paper and a table style, and get numbered pages with a title.",
    group: "Create",
    accepts: ["sheet"],
    steps: ["Pick a sheet from the workbook", "Choose A4, F4, Legal or A3, landscape or portrait", "Choose a table style and a title", "Pages are numbered for you"],
    keywords: ["excel", "xlsx", "xls", "csv", "table", "tabel", "konversi"],
    phase: 3,
    ready: true,
  },
  {
    slug: "compress",
    name: "Compress & resize",
    summary: "Get a PDF under the limit of an upload portal",
    description: "Aim for a file size, compare the page before and after, and set every page to the same paper.",
    group: "Edit",
    accepts: ["pdf"],
    steps: ["Aim for 500 KB, 1 MB or 2 MB", "Or set DPI and quality yourself", "Compare before and after side by side", "Set all pages to A4 or Letter"],
    keywords: ["kompres", "kecilkan", "ukuran", "size", "reduce", "smaller", "cpns", "beasiswa", "dpi"],
    phase: 3,
    ready: true,
  },
  {
    slug: "organize",
    name: "Merge, split & reorder",
    summary: "Arrange pages like cards on a table",
    description: "See every page, drag it where it belongs, rotate, duplicate, delete, or pull a range into a new file.",
    group: "Edit",
    accepts: ["pdf"],
    steps: ["Open one PDF or several", "Drag pages into order", "Rotate, duplicate or delete", "Extract a range such as 1-3, 5, 9-12"],
    keywords: ["gabung", "pisah", "merge", "split", "halaman", "urutkan", "rotate", "putar", "hapus"],
    phase: 4,
    ready: false,
  },
  {
    slug: "pdf-to-images",
    name: "PDF to images",
    summary: "Save pages as sharp PNG or JPG files",
    description: "Render all pages or a range at 150 or 300 DPI, then save them one by one or as a ZIP.",
    group: "Edit",
    accepts: ["pdf"],
    steps: ["Choose all pages or a range", "Pick PNG or JPG", "Render at 150 or 300 DPI", "Save single pages or one ZIP"],
    keywords: ["png", "jpg", "extract", "ekstrak", "gambar", "zip", "dpi"],
    phase: 2,
    ready: true,
  },
  {
    slug: "sign-watermark",
    name: "Sign & watermark",
    summary: "Place your signature, mark copies against misuse",
    description: "Draw a signature or load a transparent PNG, place it on any page, and stamp a diagonal watermark on ID copies.",
    group: "Protect",
    accepts: ["pdf"],
    steps: ["Draw with a finger or mouse", "Drag and size it on the page", "Stamp a diagonal text, once or tiled", "Keep signatures in your account, if you want"],
    keywords: ["tanda tangan", "ttd", "signature", "watermark", "cap", "stempel", "ktp"],
    phase: 4,
    ready: false,
  },
  {
    slug: "inspect",
    name: "Clean metadata",
    summary: "See what a PDF says about you, and remove it",
    description: "Read the hidden author, software and dates of a PDF, and strip them before you share it.",
    group: "Protect",
    accepts: ["pdf"],
    steps: ["Read the hidden fields", "Remove them all at once", "Save a clean copy"],
    keywords: ["metadata", "author", "privacy", "privasi", "bersihkan", "exif"],
    phase: 4,
    ready: false,
  },
  {
    slug: "protect",
    name: "Lock & unlock",
    summary: "Add a password, or remove one you know",
    description: "Encrypt a PDF before it goes out by email or WhatsApp, or save an open copy of one whose password you have.",
    group: "Protect",
    accepts: ["pdf"],
    steps: ["Set a password for opening", "Or enter the one you know", "Save the locked or open copy"],
    keywords: ["password", "encrypt", "kunci", "sandi", "buka", "unlock", "decrypt"],
    phase: 4,
    ready: false,
  },
];

export const TOOL_GROUPS: readonly ToolGroup[] = ["Create", "Edit", "Protect"];

export function toolBySlug(slug: string): Tool | undefined {
  return TOOLS.find((tool) => tool.slug === slug);
}

/**
 * How well a tool answers a search, from 0 to 1. Every typed word has to begin a word of the name or of the keywords.
 * Looser matching finds "Scan" for "tanda", because the letters are in there somewhere.
 */
export function matchScore(name: string, query: string, keywords: readonly string[] = []): number {
  const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const typed = words(query);
  if (typed.length === 0) return 1;
  const inName = words(name);
  const inKeywords = keywords.flatMap(words);
  let score = 1;
  for (const word of typed) {
    if (inName.some((candidate) => candidate.startsWith(word))) continue;
    if (!inKeywords.some((candidate) => candidate.startsWith(word))) return 0;
    score = 0.6;
  }
  return score;
}

/** Finished tools come first, then those that can take most kinds of file in the tray. */
export function toolsFor(kinds: readonly FileKind[]): Tool[] {
  const present = [...new Set(kinds)];
  const score = (tool: Tool) => present.filter((kind) => tool.accepts.includes(kind)).length;
  return TOOLS.filter((tool) => score(tool) > 0).sort((a, b) => Number(b.ready) - Number(a.ready) || score(b) - score(a));
}
