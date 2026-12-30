import { PDFDocument } from "pdf-lib";
import type { Bytes } from "./images";

export interface PicturePage {
  jpeg: Bytes;
  /** Size in points of the page it was made from, as a reader sees it. */
  width: number;
  height: number;
}

/** A PDF in which every page is one picture, on its own size or centered on the given paper. */
export async function picturePdf(pages: readonly PicturePage[], paper: { width: number; height: number } | null): Promise<Bytes> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setProducer("Deceng PDF");
  for (const { jpeg, width, height } of pages) {
    const size = paper ?? { width, height };
    const factor = Math.min(size.width / width, size.height / height);
    const image = await pdf.embedJpg(jpeg);
    pdf.addPage([size.width, size.height]).drawImage(image, { x: (size.width - width * factor) / 2, y: (size.height - height * factor) / 2, width: width * factor, height: height * factor });
  }
  return (await pdf.save({ objectsPerTick: Infinity })) as Bytes;
}
