"use client";

import { motion, type Variants } from "framer-motion";
import type { ComponentType } from "react";
import type { ToolSlug } from "@/lib/tools";
import { SPRING } from "@/lib/utils";
import { Lines, Paper, SIGNATURE, Table } from "./paper";

/**
 * One small scene per tool. At rest it shows the problem, and when the tile is pointed at or focused it shows the result.
 * The tile sets "rest" and "active"; the parts below follow.
 */
const move = (rest: Record<string, number | string>, active: Record<string, number | string>): Variants => ({
  rest: { ...rest, transition: SPRING },
  active: { ...active, transition: SPRING },
});

function Scan() {
  const corner = "absolute size-[18px] rounded-full border-[3px] border-white bg-on-coral shadow-[0_2px_6px_rgb(0_0_0/0.4)]";
  return (
    <div className="grid size-full place-items-center [perspective:640px]">
      <motion.div className="relative w-[46%] max-w-[270px]" variants={move({ rotateX: 38, rotateY: -20, rotateZ: 13, scale: 1 }, { rotateX: 0, rotateY: 0, rotateZ: 0, scale: 1.02 })}>
        <Paper className="w-full p-[12%]">
          <span className="block h-[6px] w-[54%] rounded-full bg-pencil/80" />
          <Lines widths={[34]} className="mt-2" />
          <Lines widths={[100, 95, 98, 88, 100, 58]} className="mt-6" />
          <Lines widths={[97, 100, 90, 44]} className="mt-5" />
          <motion.div className="absolute inset-0 bg-linear-to-tr from-black/45 via-black/5 to-transparent" variants={move({ opacity: 1 }, { opacity: 0 })} />
        </Paper>
        <span className="absolute inset-0 border-2 border-white" />
        <span className={`${corner} -top-[9px] -left-[9px]`} />
        <span className={`${corner} -top-[9px] -right-[9px]`} />
        <span className={`${corner} -bottom-[9px] -left-[9px]`} />
        <span className={`${corner} -right-[9px] -bottom-[9px]`} />
      </motion.div>
    </div>
  );
}

function Compress() {
  return (
    <div className="flex size-full flex-col justify-center px-6 sm:px-7">
      <div className="relative">
        <div className="flex h-14 items-stretch overflow-hidden rounded-xl bg-ink/10 sm:h-16">
          <motion.div className="relative h-full origin-left overflow-hidden rounded-xl" initial={false} variants={move({ width: "92%" }, { width: "31%" })}>
            <motion.div className="absolute inset-0 bg-coral" variants={move({ opacity: 1 }, { opacity: 0 })} />
            <motion.div className="absolute inset-0 bg-emerald" variants={move({ opacity: 0 }, { opacity: 1 })} />
            <div className="absolute inset-0 opacity-25" style={{ backgroundImage: "repeating-linear-gradient(90deg, #22030a 0 1px, transparent 1px 7px)" }} />
          </motion.div>
        </div>
        <div className="absolute -top-2.5 -bottom-2.5 left-[42%] w-0.5 rounded-full bg-ink" />
        <span className="absolute top-full left-[42%] mt-3.5 -translate-x-1/2 font-mono text-xs whitespace-nowrap text-muted">1 MB limit</span>
      </div>
    </div>
  );
}

function Spreadsheet() {
  return (
    <div className="relative size-full">
      <motion.div className="absolute top-[16%] left-[13%] grid w-[52%] grid-cols-4 gap-px overflow-hidden rounded-md bg-line-strong p-px" variants={move({ x: 0, opacity: 1 }, { x: -14, opacity: 0.45 })}>
        {Array.from({ length: 28 }, (_, cell) => <span key={cell} className="h-[15px] bg-raised px-[5px] py-[6px]"><span className="block h-[3px] rounded-full bg-emerald/70" style={{ width: `${35 + ((cell * 29) % 60)}%` }} /></span>)}
      </motion.div>
      <motion.div className="absolute top-[24%] right-[11%] w-[43%]" variants={move({ x: 0, y: 26, rotate: 7 }, { x: -12, y: 0, rotate: 0 })}>
        <Paper className="p-[9%]"><span className="mb-2 block h-1 w-1/2 rounded-full bg-pencil/75" /><Table rows={9} /></Paper>
      </motion.div>
    </div>
  );
}

function Organize() {
  const page = (number: number) => <Paper className="grid w-full place-items-center"><span className="text-[17px] font-bold text-pencil/80">{number}</span></Paper>;
  return (
    <div className="grid size-full place-items-center px-6">
      <div className="grid w-full max-w-[158px] grid-cols-3 gap-2">
        {page(1)}
        <motion.div className="z-10" variants={move({ x: "58%", y: "-16%", rotate: 9 }, { x: 0, y: 0, rotate: 0 })}>{page(2)}</motion.div>
        <motion.div variants={move({ x: 0 }, { x: 0 })}>{page(3)}</motion.div>
        <div className="col-span-3 grid grid-cols-3 gap-2">{page(4)}{page(5)}{page(6)}</div>
      </div>
    </div>
  );
}

function Sign() {
  return (
    <div className="relative size-full">
      <Paper className="absolute top-[18%] left-1/2 aspect-auto h-[120%] w-[74%] max-w-[380px] -translate-x-1/2 p-6">
        <Lines widths={[100, 94, 62]} />
        <p className="absolute inset-0 grid -rotate-[14deg] place-items-center pb-[12%] text-[clamp(17px,2vw,25px)] font-extrabold tracking-[-0.01em] whitespace-nowrap text-coral/30">FOR VERIFICATION ONLY</p>
        <div className="absolute inset-x-[14%] top-[34%] border-b border-pencil/35">
          <svg viewBox="0 0 112 44" className="mx-auto h-[70px] w-auto max-w-full" fill="none" stroke="#4338ca" strokeWidth="2.6" strokeLinecap="round">
            <motion.path d={SIGNATURE} variants={{ rest: { pathLength: 1 }, active: { pathLength: [0, 1], transition: { duration: 0.9, ease: "easeInOut" } } }} />
          </svg>
        </div>
      </Paper>
    </div>
  );
}

function Photo({ hue }: { hue: 0 | 1 | 2 }) {
  const [sky, hill, near] = ([["#c9d3ff", "#5b63d6", "#343a96"], ["#ffd9df", "#f0637c", "#a21c3b"], ["#c9f2e2", "#2fae82", "#0b6b4d"]] as const)[hue];
  return <svg viewBox="0 0 80 60" className="block w-full rounded-[3px] border-[3px] border-white shadow-paper"><rect width="80" height="60" fill={sky} /><circle cx={56 - hue * 14} cy="18" r="6" fill="#fff" /><path d="M0 46 24 22l16 16 10-9 30 23v8H0Z" fill={hill} /><path d="M0 56 22 40l20 13 16-9 22 12v4H0Z" fill={near} /></svg>;
}

function ImagesToPdf() {
  return (
    <div className="grid size-full place-items-center">
      <div className="relative w-[40%] max-w-[100px]">
        <motion.div variants={move({ opacity: 0.35 }, { opacity: 1 })}><Paper className="w-full" /></motion.div>
        <motion.div className="absolute top-[6%] left-[10%] w-[80%]" variants={move({ x: "-62%", y: "4%", rotate: -14 }, { x: 0, y: 0, rotate: 0 })}><Photo hue={0} /></motion.div>
        <motion.div className="absolute top-[35%] left-[10%] w-[80%]" variants={move({ x: "60%", y: "-34%", rotate: 10 }, { x: 0, y: 0, rotate: 0 })}><Photo hue={1} /></motion.div>
        <motion.div className="absolute top-[64%] left-[10%] w-[80%]" variants={move({ x: "8%", y: "2%", rotate: -3 }, { x: 0, y: 0, rotate: 0 })}><Photo hue={2} /></motion.div>
      </div>
    </div>
  );
}

function PdfToImages() {
  const tile = "absolute size-1/2 overflow-hidden rounded-[3px] bg-paper ring-1 ring-black/10";
  const parts = [
    { place: "top-0 left-0", rest: { x: 0, y: 0 }, to: { x: -11, y: -9, rotate: -5 } },
    { place: "top-0 right-0", rest: { x: 0, y: 0 }, to: { x: 11, y: -7, rotate: 4 } },
    { place: "bottom-0 left-0", rest: { x: 0, y: 0 }, to: { x: -10, y: 8, rotate: 4 } },
    { place: "right-0 bottom-0", rest: { x: 0, y: 0 }, to: { x: 12, y: 10, rotate: -4 } },
  ];
  return (
    <div className="grid size-full place-items-center">
      <div className="relative aspect-[210/297] w-[44%] max-w-[110px]">
        {parts.map((part, index) => (
          <motion.div key={part.place} className={`${tile} ${part.place}`} variants={move({ ...part.rest, rotate: 0 }, part.to)}>
            <div className="absolute aspect-[210/297] w-[200%] p-[16%]" style={{ left: index % 2 ? "-100%" : 0, top: index > 1 ? "-100%" : 0 }}>
              <svg viewBox="0 0 80 52" className="w-full"><rect width="80" height="52" fill="#c9d3ff" /><path d="M0 44 26 16l18 18 10-8 26 20v6H0Z" fill="#5b63d6" /></svg>
              <Lines widths={[100, 92, 98, 60]} className="mt-2.5" />
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function Inspect() {
  const rows = [["Author", "Andi B."], ["Creator", "Microsoft Word"], ["Created", "3 Feb, 02:14"]] as const;
  return (
    <div className="flex size-full flex-col justify-center gap-2.5 px-6 sm:px-7">
      {rows.map(([name, value], index) => (
        <div key={name} className="flex items-center justify-between gap-4 text-sm">
          <span className="text-muted">{name}</span>
          <span className="relative px-1.5 py-0.5 font-mono text-[13px]">
            {value}
            <motion.span className="absolute inset-0 origin-left rounded-[3px] bg-ink" variants={{ rest: { scaleX: index === 0 ? 0.42 : 0, transition: SPRING }, active: { scaleX: 1, transition: { ...SPRING, delay: index * 0.07 } } }} />
          </span>
        </div>
      ))}
    </div>
  );
}

function Protect() {
  return (
    <div className="grid size-full place-items-center">
      <div className="flex items-center gap-5">
        <svg viewBox="0 0 64 76" className="h-[92px] w-auto overflow-visible" aria-hidden="true">
          <motion.path d="M16 36V22a16 16 0 0 1 32 0v14" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" className="text-muted" variants={move({ y: -13 }, { y: 0 })} />
          <rect x="4" y="33" width="56" height="42" rx="11" fill="#6366f1" />
          <circle cx="32" cy="51" r="5" fill="#fff" /><path d="M32 53v9" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        </svg>
        <div className="flex gap-2 rounded-xl border border-line-strong px-4 py-4">
          {[0, 1, 2, 3, 4, 5].map((dot) => <motion.span key={dot} className="size-2 rounded-full bg-ink" variants={{ rest: { opacity: dot < 2 ? 1 : 0.18 }, active: { opacity: 1, transition: { delay: dot * 0.05 } } }} />)}
        </div>
      </div>
    </div>
  );
}

const SCENES: Record<ToolSlug, ComponentType> = {
  scan: Scan,
  compress: Compress,
  "spreadsheet-to-pdf": Spreadsheet,
  organize: Organize,
  "sign-watermark": Sign,
  "images-to-pdf": ImagesToPdf,
  "pdf-to-images": PdfToImages,
  inspect: Inspect,
  protect: Protect,
};

export function Vignette({ slug }: { slug: ToolSlug }) {
  const Scene = SCENES[slug];
  return <div className="size-full" aria-hidden="true"><Scene /></div>;
}
