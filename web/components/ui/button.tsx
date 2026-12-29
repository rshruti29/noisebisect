import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

const styles = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-solid font-medium whitespace-nowrap no-underline transition duration-200 disabled:cursor-default disabled:opacity-60",
  {
    variants: {
      variant: {
        primary: "border-transparent bg-violet text-white hover:bg-violet-deep hover:shadow-[0_0_2rem_#8b5cf659]",
        glass: "border-line bg-mint/5 text-ink hover:border-mint/40 hover:bg-mint/10",
      },
      size: { md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-base", icon: "size-11 p-0" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Props = ComponentProps<"button"> & VariantProps<typeof styles> & { asChild?: boolean };

/** `asChild` puts the button look on the child, for links. */
export function Button({ className, variant, size, asChild, ...props }: Props) {
  const Tag = asChild ? Slot : "button";
  return <Tag className={cn(styles({ variant, size }), className)} {...props} />;
}
