import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

/** Shimmering stand-in for content that is loading. Takes its colour from the text around it. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("skeleton block rounded-lg", className)} />;
}

/** Tells screen readers that the skeletons inside stand for loading content. */
export function Loading({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
