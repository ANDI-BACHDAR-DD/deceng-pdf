import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap font-semibold transition-[background-color,border-color,color,scale,opacity] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-coral text-on-coral hover:bg-[#ff5c78]",
        secondary: "border border-line-strong bg-raised text-ink hover:bg-raised-2",
        ghost: "text-muted hover:bg-raised-2 hover:text-ink",
        ink: "bg-ink text-canvas hover:opacity-90",
      },
      size: {
        sm: "h-9 rounded-[10px] px-3 text-[13px] [&_svg]:size-4",
        md: "h-11 rounded-xl px-4 text-sm [&_svg]:size-[18px]",
        lg: "h-12 rounded-[14px] px-5 text-[15px] [&_svg]:size-5",
        icon: "size-10 rounded-xl [&_svg]:size-[18px]",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export function Button({ className, variant, size, asChild = false, type, ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot.Root : "button";
  return <Component className={cn(buttonVariants({ variant, size }), className)} {...(asChild ? {} : { type: type ?? "button" })} {...props} />;
}
