"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { ToolSlug } from "@/lib/tools";

/** Cameras, canvases and the PDF engines exist only in a browser, so these parts are never rendered on a server. */
const loading = () => <div className="mat mt-7 min-h-[380px] rounded-[28px] border md:mt-9 lg:min-h-[560px]" />;
const ENGINES: Record<ToolSlug, ComponentType> = {
  scan: dynamic(() => import("./scan/scan-tool"), { ssr: false, loading }),
  "images-to-pdf": dynamic(() => import("./images/images-tool"), { ssr: false, loading }),
  "spreadsheet-to-pdf": dynamic(() => import("./sheet/sheet-tool"), { ssr: false, loading }),
  compress: dynamic(() => import("./compress/compress-tool"), { ssr: false, loading }),
  organize: dynamic(() => import("./organize/organize-tool"), { ssr: false, loading }),
  "sign-watermark": dynamic(() => import("./sign/sign-tool"), { ssr: false, loading }),
  inspect: dynamic(() => import("./inspect/inspect-tool"), { ssr: false, loading }),
  protect: dynamic(() => import("./protect/protect-tool"), { ssr: false, loading }),
  "pdf-to-images": dynamic(() => import("./pdf-images/pdf-images-tool"), { ssr: false, loading }),
};

export function ToolBody({ slug }: { slug: ToolSlug }) {
  const Engine = ENGINES[slug];
  return <Engine />;
}
