import { PDFArray, PDFDict, PDFNumber, PDFRef, type PDFDocument, type PDFPage } from "pdf-lib";
import { PAPER } from "@/lib/pdf/layout";
import { name } from "./pdf-objects";

export type PageResize = "keep" | "a4-portrait" | "a4-landscape" | "letter";

/** Width and height as a reader sees the page, or null to leave pages as they are. */
export function paperFor(resize: PageResize): { width: number; height: number } | null {
  if (resize === "keep") return null;
  if (resize === "a4-landscape") return { width: PAPER.a4.height, height: PAPER.a4.width };
  return resize === "letter" ? { ...PAPER.letter } : { ...PAPER.a4 };
}

/** Lists of coordinates in links, comments and form fields, x and y in turns. */
const POINTS = ["Rect", "QuadPoints", "Vertices", "L", "CL"];

function resizePage(page: PDFPage, paper: { width: number; height: number }): void {
  const box = page.getCropBox();
  // A turned page stores its content lying down, so the paper has to lie down with it.
  const lying = ((page.getRotation().angle % 180) + 180) % 180 === 90;
  const width = lying ? paper.height : paper.width;
  const height = lying ? paper.width : paper.height;
  const factor = Math.min(width / box.width, height / box.height);
  const dx = (width - box.width * factor) / 2 - box.x * factor;
  const dy = (height - box.height * factor) / 2 - box.y * factor;
  if (Math.abs(factor - 1) < 0.002 && Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;

  const { context } = page.doc;
  const number = (value: number) => value.toFixed(5);
  // The clip keeps out what lay outside of the visible page and would now slide into view.
  const start = `q ${number(factor)} 0 0 ${number(factor)} ${number(dx)} ${number(dy)} cm ${number(box.x)} ${number(box.y)} ${number(box.width)} ${number(box.height)} re W n q\n`;
  page.node.normalize();
  if (!page.node.wrapContentStreams(context.register(context.flateStream(start)), context.register(context.flateStream("\nQ Q")))) return;

  const annotations = page.node.Annots();
  for (let i = 0; i < (annotations?.size() ?? 0); i += 1) {
    const annotation = context.lookup(annotations!.get(i));
    if (!(annotation instanceof PDFDict)) continue;
    for (const key of POINTS) {
      const list = context.lookup(annotation.get(name(key)));
      if (!(list instanceof PDFArray)) continue;
      const moved = list.asArray().map((item, index) => {
        const value = item instanceof PDFRef ? context.lookup(item) : item;
        return value instanceof PDFNumber ? value.asNumber() * factor + (index % 2 === 0 ? dx : dy) : 0;
      });
      annotation.set(name(key), context.obj(moved));
    }
  }
  for (const key of ["CropBox", "TrimBox", "BleedBox", "ArtBox"]) page.node.delete(name(key));
  page.setMediaBox(0, 0, width, height);
}

export function resizePages(pdf: PDFDocument, resize: PageResize): void {
  const paper = paperFor(resize);
  if (paper) for (const page of pdf.getPages()) resizePage(page, paper);
}
