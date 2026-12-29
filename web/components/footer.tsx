import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { GITHUB } from "../lib/links";
import { GitHubMark, Logo } from "./brand";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Overview", href: "/" },
      { label: "Bisect", href: "/bisect" },
      { label: "Commit reviews", href: "/reviews" },
      { label: "Model results", href: "/model" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Documentation", href: `${GITHUB}#try-it` },
      { label: "Architecture", href: "/#technology" },
      { label: "Model card", href: `${GITHUB}/blob/main/MODEL_CARD.md` },
    ],
  },
  {
    title: "Project",
    links: [
      { label: "About", href: `${GITHUB}#readme` },
      { label: "Limitations", href: `${GITHUB}#limitations` },
      { label: "Issues", href: `${GITHUB}/issues` },
    ],
  },
];

const link = "text-soft no-underline transition-colors hover:text-ink";

export function Footer() {
  return (
    <footer className="relative mt-24 border-0 border-t border-solid border-line bg-linear-to-b from-gunmetal/50 to-gunmetal-deep">
      <div className="mx-auto max-w-(--page) px-5">
        <div className="grid gap-12 py-16 lg:grid-cols-[5fr_7fr]">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-4 mb-0 text-[0.95rem] text-soft">
              A regression guard for LLM apps and agents. It scores risky changes, measures the noise, and tracks
              down the commit that made quality drop.
            </p>
            <p className="mt-5 mb-0 text-sm text-tan">Predict. Bisect. Fix.</p>
          </div>
          <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
            {COLUMNS.map((c) => (
              <nav key={c.title} aria-label={c.title}>
                <h2 className="m-0 text-sm font-medium text-ink">{c.title}</h2>
                <ul className="mt-4 mb-0 grid list-none gap-3 p-0 text-[0.95rem]">
                  {c.links.map((l) => (
                    <li key={l.label}>
                      {l.href.startsWith("http")
                        ? <a href={l.href} className={link}>{l.label}</a>
                        : <Link href={l.href} className={link}>{l.label}</Link>}
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-0 border-t border-solid border-line py-6 text-sm text-soft">
          <span>© {new Date().getFullYear()} NoiseBisect</span>
          <div className="flex items-center gap-6">
            <a href={GITHUB} className={`${link} inline-flex items-center gap-2`}><GitHubMark />GitHub</a>
            <a href="#top" className={`${link} inline-flex items-center gap-2`}>Back to top<ArrowUp aria-hidden size={16} /></a>
          </div>
        </div>
      </div>
    </footer>
  );
}
