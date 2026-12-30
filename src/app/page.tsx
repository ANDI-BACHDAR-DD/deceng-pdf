import { About } from "@/components/hub/about";
import { DropStage } from "@/components/hub/drop-stage";
import { ToolBento } from "@/components/hub/tool-bento";
import { SITE } from "@/lib/site";

export default function StudioPage() {
  return (
    <div className="mx-auto max-w-[1280px]">
      <DropStage />
      <section aria-labelledby="tools" className="mt-12 md:mt-16">
        <h2 id="tools" className="mb-5 text-[26px] font-bold tracking-[-0.035em] md:mb-6 md:text-[32px]">Everything a document needs</h2>
        <ToolBento />
      </section>
      <About />
      <footer className="mt-10 flex flex-wrap justify-between gap-x-6 gap-y-2 text-[13px] text-faint">
        <p>Free, without ads, and without uploads.</p>
        <a className="text-muted underline-offset-4 hover:text-ink hover:underline" href={SITE.repository}>Source code on GitHub</a>
      </footer>
    </div>
  );
}
