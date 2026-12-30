"use client";

import { useId } from "react";

export function FileName({ value, onChange, ending }: { value: string; onChange: (value: string) => void; ending: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[13px] font-medium text-muted">File name</label>
      <div className="flex h-12 items-center rounded-[14px] border border-line-strong bg-canvas pr-3.5 focus-within:border-indigo focus-within:outline-2 focus-within:outline-indigo/50">
        <input id={id} value={value} maxLength={120} spellCheck={false} autoComplete="off" onChange={(event) => onChange(event.target.value)} className="h-full min-w-0 flex-1 bg-transparent pl-3.5 text-base outline-none sm:text-[15px]" />
        <span className="font-mono text-[13px] text-faint">{ending}</span>
      </div>
    </div>
  );
}
