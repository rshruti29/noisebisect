"use client";

import { motion, MotionConfig } from "framer-motion";
import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { GITHUB, NAV } from "../lib/links";
import { cn } from "../lib/utils";
import { GitHubMark, Logo } from "./brand";
import { Button } from "./ui/button";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "./ui/sheet";

const SECTIONS = NAV.filter((n) => n.href.startsWith("/#")).map((n) => n.href.slice(2));

/** Whether the page has scrolled, and the landing section in the middle of the screen. */
function useScroll(path: string) {
  const [scrolled, setScrolled] = useState(false);
  const [section, setSection] = useState("");
  useEffect(() => {
    const update = () => {
      setScrolled(scrollY > 12);
      const inView = SECTIONS.find((id) => {
        const box = document.getElementById(id)?.getBoundingClientRect();
        return box && box.top <= innerHeight / 2 && box.bottom > innerHeight / 2;
      });
      setSection(inView ?? "");
    };
    update();
    addEventListener("scroll", update, { passive: true });
    return () => removeEventListener("scroll", update);
  }, [path]);
  return { scrolled, section };
}

export function Navbar() {
  const path = usePathname();
  const { scrolled, section } = useScroll(path);
  const [open, setOpen] = useState(false);
  const current = path === "/" && section ? `/#${section}` : path;
  const mark = (href: string) => (href === current ? (href.includes("#") ? "location" : "page") : undefined);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-0 border-b border-solid border-transparent transition-colors duration-300",
        scrolled && "border-line bg-gunmetal-deep/80 backdrop-blur-xl",
      )}
    >
      <div className="flex h-18 items-center justify-between gap-6 px-(--gut)">
        <Link href="/" className="flex no-underline" aria-label="NoiseBisect home"><Logo /></Link>

        <div className="hidden items-center gap-6 min-[1121px]:flex">
          <MotionConfig reducedMotion="user">
            <nav aria-label="Main" className="flex items-center gap-1">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={mark(n.href)}
                  className={cn(
                    "relative rounded-lg px-3 py-2 text-sm whitespace-nowrap no-underline transition-colors hover:text-white",
                    mark(n.href) ? "text-white" : "text-mint",
                  )}
                >
                  {n.label}
                  {mark(n.href) && (
                    <motion.span
                      layoutId="nav-active"
                      transition={{ duration: 0.25, ease: "easeOut" }}
                      className="absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-peach"
                    />
                  )}
                </Link>
              ))}
            </nav>
          </MotionConfig>
          <Button asChild variant="glass"><a href={GITHUB}><GitHubMark />GitHub</a></Button>
        </div>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="glass" size="icon" aria-label="Open menu" className="min-[1121px]:hidden"><Menu aria-hidden size={20} /></Button>
          </SheetTrigger>
          <SheetContent title="Menu">
            <nav aria-label="Main" className="flex flex-col">
              {NAV.map((n) => (
                <SheetClose asChild key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={mark(n.href)}
                    className={cn(
                      "border-0 border-b border-solid border-line py-3.5 text-lg no-underline",
                      mark(n.href) ? "text-peach" : "text-ink",
                    )}
                  >
                    {n.label}
                  </Link>
                </SheetClose>
              ))}
            </nav>
            <Button asChild size="lg"><a href={GITHUB}><GitHubMark />View on GitHub</a></Button>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
