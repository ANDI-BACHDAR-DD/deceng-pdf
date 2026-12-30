import { DropStage } from "@/components/hub/drop-stage";
import { ToolBento } from "@/components/hub/tool-bento";
import { SITE } from "@/lib/site";
import { TOOLS } from "@/lib/tools";

export default function StudioPage() {
  const waiting = TOOLS.every((tool) => !tool.ready);
  return (
    <div className="mx-auto max-w-[1280px]">
      <DropStage />
      <section aria-labelledby="tools" className="mt-12 md:mt-16">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 md:mb-6">
          <h2 id="tools" className="text-[26px] font-bold tracking-[-0.035em] md:text-[32px]">Everything a document needs</h2>
          {waiting ? <p className="text-sm text-muted">Early preview: files open here, the tools follow one by one.</p> : null}
        </div>
        <ToolBento />
      </section>
      <footer className="mt-14 flex flex-wrap justify-between gap-x-6 gap-y-2 border-t pt-6 text-[13px] text-faint">
        <p>Built by <a className="text-muted underline-offset-4 hover:text-ink hover:underline" href={SITE.author.url}>{SITE.author.name}</a></p>
        <a className="text-muted underline-offset-4 hover:text-ink hover:underline" href={SITE.repository}>Source code on GitHub</a>
      </footer>
    </div>
  );
}
