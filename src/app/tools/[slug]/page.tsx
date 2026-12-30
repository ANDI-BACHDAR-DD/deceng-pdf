import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ToolBody } from "@/components/tool/tool-body";
import { toolBySlug, TOOLS } from "@/lib/tools";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return TOOLS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tool = toolBySlug((await params).slug);
  return tool ? { title: tool.name, description: `${tool.description} No upload.` } : {};
}

export default async function ToolPage({ params }: Props) {
  const tool = toolBySlug((await params).slug);
  if (!tool) notFound();
  return (
    <div className="mx-auto max-w-[1280px]">
      <h1 className="pt-3 text-[32px] leading-[1.05] font-bold tracking-[-0.04em] md:pt-5 md:text-[46px]">{tool.name}</h1>
      <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-muted md:text-base">{tool.description}</p>
      <ToolBody slug={tool.slug} />
    </div>
  );
}
