"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { TOOLS, type ToolSlug } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { Vignette } from "./vignettes";

const MotionLink = motion.create(Link);

/** Size says how often a tool is reached for. Sixteen cells, no holes, on a grid of four. */
const LAYOUT: readonly { slug: ToolSlug; area: string }[] = [
  { slug: "scan", area: "col-span-2 row-span-2" },
  { slug: "compress", area: "col-span-2" },
  { slug: "spreadsheet-to-pdf", area: "" },
  { slug: "organize", area: "" },
  { slug: "images-to-pdf", area: "" },
  { slug: "pdf-to-images", area: "" },
  { slug: "sign-watermark", area: "col-span-2" },
  { slug: "inspect", area: "col-span-2" },
  { slug: "protect", area: "col-span-2" },
];

export function ToolBento() {
  return (
    <ul className="grid auto-rows-[204px] grid-cols-2 gap-3 md:auto-rows-[272px] md:gap-4 xl:grid-cols-4">
      {LAYOUT.map(({ slug, area }) => {
        const tool = TOOLS.find((candidate) => candidate.slug === slug);
        if (!tool) return null;
        const lead = slug === "scan";
        return (
          <li key={slug} className={area}>
            <MotionLink href={`/tools/${slug}`} initial="rest" animate="rest" whileHover="active" whileFocus="active" whileTap="active" className={cn("flex h-full flex-col overflow-hidden rounded-[24px]", lead ? "bg-coral text-on-coral" : "border bg-raised hover:border-line-strong")}>
              <div className={cn("min-h-0 flex-1 overflow-hidden", !lead && "bg-well")}><Vignette slug={slug} /></div>
              <div className={cn("relative px-4 pt-3 pb-4 md:px-5 md:pb-5", !lead && "bg-raised", lead && "md:px-7 md:pb-7")}>
                {tool.ready ? null : <span className="absolute top-3 right-4 text-xs text-faint md:right-5">Soon</span>}
                <p className={cn("font-semibold tracking-[-0.02em]", lead ? "text-[24px] md:text-[34px] md:leading-tight md:tracking-[-0.035em]" : "text-[15px] leading-snug md:text-[17px]")}>{tool.name}</p>
                <p className={cn("mt-1 text-[13px] leading-snug", lead ? "text-[14px] md:text-base" : area === "" ? "hidden text-muted md:block" : "text-muted")}>{tool.summary}</p>
              </div>
            </MotionLink>
          </li>
        );
      })}
    </ul>
  );
}
