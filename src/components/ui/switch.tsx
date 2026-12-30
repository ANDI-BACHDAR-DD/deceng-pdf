"use client";

import { Switch } from "radix-ui";
import { useId } from "react";

export function SwitchField({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <label htmlFor={id} className="text-[13.5px] font-medium">{label}</label>
        {hint ? <p id={`${id}-hint`} className="mt-1 text-xs leading-relaxed text-faint">{hint}</p> : null}
      </div>
      <Switch.Root id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} aria-describedby={hint ? `${id}-hint` : undefined} className="relative mt-0.5 h-7 w-12 shrink-0 rounded-full bg-line-strong transition-colors data-[state=checked]:bg-coral disabled:opacity-50">
        <Switch.Thumb className="block size-[22px] translate-x-[3px] rounded-full bg-white shadow-[0_1px_4px_rgb(0_0_0/0.4)] transition-transform duration-200 data-[state=checked]:translate-x-[23px]" />
      </Switch.Root>
    </div>
  );
}
