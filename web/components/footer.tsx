import { ArrowUp } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { GITHUB } from "../lib/links";
import { Logo } from "./brand";
import { History } from "./history";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "How it works", href: "/#how" },
      { label: "Live demo", href: "/bisect" },
      { label: "Commit reviews", href: "/reviews" },
      { label: "Results", href: "/model" },
    ],
  },
  {
    title: "Learn",
    links: [
      { label: "Set it up", href: `${GITHUB}#try-it` },
      { label: "Architecture", href: "/#technology" },
      { label: "Questions", href: "/#questions" },
      { label: "Model card", href: `${GITHUB}/blob/main/MODEL_CARD.md` },
    ],
  },
  {
    title: "Project",
    links: [
      { label: "GitHub", href: GITHUB },
      { label: "Limitations", href: `${GITHUB}#limitations` },
      { label: "Report an issue", href: `${GITHUB}/issues` },
    ],
  },
];

function To({ href, label }: { href: string; label: string }) {
  return href.startsWith("http") ? <a href={href}>{label}</a> : <Link href={href}>{label}</Link>;
}

/** Ends every page the way the hero ends: the noise settles and one commit stands out. */
export function Footer() {
  return (
    <footer className="foot-links night">
      <div className="grid h-40"><History night /></div>
      <div className="grid gap-12 px-(--gut) py-12 lg:grid-cols-[5fr_7fr] lg:gap-16">
        <div className="grid content-start justify-items-start gap-4">
          <Logo />
          <p className="body-3 max-w-sm text-soft">
            Thirty commits, one hidden regression. Blue commits are healthy. The coral one is where the score really fell.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
          {COLUMNS.map((c) => (
            <nav key={c.title} aria-label={c.title}>
              <h2 className="title-3">{c.title}</h2>
              <ul className="body-3 mt-4 grid gap-3">
                {c.links.map((l) => <li key={l.label}><To {...l} /></li>)}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="caption-1 flex flex-wrap items-center gap-x-6 gap-y-3 px-(--gut) pb-8 text-soft">
        <span className="mr-auto">© {new Date().getFullYear()} NoiseBisect</span>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <a href="#top" className="inline-flex items-center gap-2">Back to top<ArrowUp aria-hidden size={16} /></a>
      </div>
    </footer>
  );
}
