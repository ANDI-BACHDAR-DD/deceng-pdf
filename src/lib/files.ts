export type FileKind = "pdf" | "image" | "sheet";

/** What the file pickers offer. */
export const ACCEPT: Record<FileKind, string> = {
  pdf: ".pdf,application/pdf",
  image: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
  sheet: ".xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export function acceptFor(kinds: readonly FileKind[]): string {
  return kinds.map((kind) => ACCEPT[kind]).join(",");
}

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte);

/**
 * Tells what a file is from its first bytes, because names lie: scans often arrive as "ijazah.pdf" while they are photos.
 * The name decides only where the bytes cannot, which is CSV, and which Office file a ZIP container holds.
 */
export function kindOf(name: string, head: Uint8Array): FileKind | null {
  const extension = name.toLowerCase().split(".").pop() ?? "";
  // A PDF may carry a few stray bytes before its header.
  for (let at = 0; at + 4 <= head.length; at += 1) if (startsWith(head, [0x25, 0x50, 0x44, 0x46], at)) return "pdf";
  if (startsWith(head, [0xff, 0xd8, 0xff])) return "image";
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47])) return "image";
  if (startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)) return "image";
  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04])) return extension === "xlsx" ? "sheet" : null;
  if (startsWith(head, [0xd0, 0xcf, 0x11, 0xe0])) return extension === "xls" ? "sheet" : null;
  return extension === "csv" && !head.includes(0) ? "sheet" : null;
}

export async function detectKind(file: File): Promise<FileKind | null> {
  return kindOf(file.name, new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase().slice(0, 5) : "FILE";
}
