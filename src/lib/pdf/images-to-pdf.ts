import { zlibSync } from "fflate";
import { degrees, PDFDocument, PDFName, type PDFImage, type PDFPage } from "pdf-lib";
import { isJpeg, isPng, stripJpeg } from "@/lib/image/metadata";
import { place, type LayoutOptions } from "./layout";

/** One picture for one page. `turns` are quarter turns clockwise, done by the PDF and not in the pixels, so nothing is lost. */
export type PageImage =
  | { kind: "file"; bytes: Uint8Array<ArrayBuffer>; turns: number }
  /** One bit per pixel, 1 for white, rows filled up to whole bytes. */
  | { kind: "bits"; bytes: Uint8Array<ArrayBuffer>; width: number; height: number };

export interface BuildOptions extends LayoutOptions {
  onPage?: (done: number) => void;
}

function drawTurned(page: PDFPage, image: PDFImage, box: { x: number; y: number; width: number; height: number }, turns: number): void {
  const turn = ((turns % 4) + 4) % 4;
  const upright = turn % 2 === 0;
  const width = upright ? box.width : box.height;
  const height = upright ? box.height : box.width;
  // pdf-lib turns counterclockwise around the lower left corner, which then has to sit at another corner of the box.
  const origin = [
    { x: box.x, y: box.y },
    { x: box.x, y: box.y + box.height },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x + box.width, y: box.y },
  ][turn]!;
  page.drawImage(image, { ...origin, width, height, rotate: degrees(-90 * turn) });
}

export async function imagesToPdf(images: Iterable<PageImage> | AsyncIterable<PageImage>, { onPage, ...layout }: BuildOptions): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setProducer("Deceng PDF");
  let done = 0;
  for await (const image of images) {
    if (image.kind === "bits") {
      const { page: size, image: box } = place(image, layout);
      const page = pdf.addPage([size.width, size.height]);
      const stream = pdf.context.stream(zlibSync(image.bytes, { level: 9 }), {
        Type: "XObject",
        Subtype: "Image",
        Width: image.width,
        Height: image.height,
        ColorSpace: "DeviceGray",
        BitsPerComponent: 1,
        Filter: "FlateDecode",
      });
      const name = page.node.newXObject("Scan", pdf.context.register(stream));
      const content = `q ${box.width.toFixed(3)} 0 0 ${box.height.toFixed(3)} ${box.x.toFixed(3)} ${box.y.toFixed(3)} cm ${name.toString()} Do Q`;
      page.node.set(PDFName.of("Contents"), pdf.context.register(pdf.context.flateStream(content)));
    } else {
      const embedded = isJpeg(image.bytes) ? await pdf.embedJpg(stripJpeg(image.bytes)) : isPng(image.bytes) ? await pdf.embedPng(image.bytes) : null;
      if (!embedded) throw new Error("Only JPG and PNG can go into a PDF directly.");
      const seen = image.turns % 2 === 0 ? embedded.size() : { width: embedded.height, height: embedded.width };
      const { page: size, image: box } = place(seen, layout);
      drawTurned(pdf.addPage([size.width, size.height]), embedded, box, image.turns);
      // Write this picture out now, so that its original does not stay in memory until the end.
      await embedded.embed();
    }
    done += 1;
    onPage?.(done);
  }
  if (done === 0) throw new Error("Add at least one page first.");
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}
