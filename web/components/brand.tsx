import { cn } from "../lib/utils";

/** Commits in a row. The coloured one is where the score fell. */
export function Logo() {
  return (
    <span className="brand">
      <span className="flex items-center gap-0.5" aria-hidden="true">
        {["-translate-y-1", "-translate-y-1", "text-signal-ink scale-y-150", "translate-y-1", "translate-y-1"].map((c, i) => <i key={i} className={cn("block", c)} />)}
      </span>
      NoiseBisect
    </span>
  );
}
