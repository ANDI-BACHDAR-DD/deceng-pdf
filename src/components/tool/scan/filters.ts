import type { ScanFilter } from "@/lib/scan/pixels";

export const FILTERS: readonly { value: ScanFilter; label: string; hint: string }[] = [
  { value: "magic", label: "Magic color", hint: "White paper, and the colors of ink, stamps and portraits stay. Best for ID cards." },
  { value: "crisp", label: "B&W crisp", hint: "Pure black on white and the smallest file. Best for letters; photos lose their shades." },
  { value: "gray", label: "Grayscale", hint: "As photographed, without color." },
  { value: "original", label: "Original", hint: "As photographed." },
];
