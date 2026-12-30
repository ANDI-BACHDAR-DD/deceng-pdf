"use client";

import { motion } from "framer-motion";
import { ArrowUpRight, BriefcaseBusiness, CodeXml, PanelsTopLeft } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { SITE } from "@/lib/site";
import { SPRING } from "@/lib/utils";

/** Who made this, with a business card on the cutting mat that straightens itself when somebody picks it up. */
export function About() {
  const { author } = SITE;
  return (
    <section id="about" aria-labelledby="about-title" className="mat mt-14 scroll-mt-24 overflow-hidden rounded-[28px] border md:mt-20">
      <div className="grid items-center gap-10 px-5 py-10 sm:px-8 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:py-14 lg:px-11">
        <div>
          <p className="text-[15px] text-muted">Designed and built by</p>
          <h2 id="about-title" className="mt-1.5 text-[30px] leading-[1.06] font-bold tracking-[-0.04em] text-balance md:text-[42px]">{author.name}</h2>
          <p className="mt-5 max-w-[54ch] text-[15px] leading-relaxed text-muted md:text-base">Deceng PDF is a private answer to online PDF converters: every tool runs on your own device, and the code is open for anyone to check. See what else Andi has made, or get in touch.</p>
          <div className="mt-7 flex flex-wrap gap-2.5">
            <Button asChild variant="primary" size="lg"><a href={author.linkedin} target="_blank" rel="me noopener noreferrer"><BriefcaseBusiness strokeWidth={2} /> LinkedIn</a></Button>
            <Button asChild size="lg"><a href={author.url} target="_blank" rel="me noopener noreferrer"><PanelsTopLeft strokeWidth={1.75} /> Portfolio</a></Button>
            <Button asChild size="lg"><a href={author.github} target="_blank" rel="me noopener noreferrer"><CodeXml strokeWidth={1.75} /> GitHub</a></Button>
          </div>
        </div>
        <motion.a href={author.url} target="_blank" rel="me noopener noreferrer" aria-label={`Portfolio of ${author.name}`} initial={{ rotate: -5 }} animate={{ rotate: -5 }} whileHover={{ rotate: 0, y: -6 }} whileFocus={{ rotate: 0, y: -6 }} transition={SPRING} className="relative mx-auto flex aspect-[85/55] w-full max-w-[380px] flex-col justify-between rounded-[10px] bg-paper p-6 text-pencil shadow-paper sm:p-7">
          <div className="flex items-start justify-between"><Logo className="size-10" /><ArrowUpRight className="size-5 text-pencil/45" aria-hidden="true" /></div>
          <div>
            <p className="text-[19px] leading-tight font-bold tracking-[-0.025em] sm:text-[21px]">Andi Bachdar<br />Dachlan Daimina</p>
            <p className="mt-2 font-mono text-[11.5px] text-pencil/65">andi-bachdar-dd.vercel.app</p>
          </div>
        </motion.a>
      </div>
    </section>
  );
}
