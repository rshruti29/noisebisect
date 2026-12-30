"use client";

import { GithubLogo } from "@phosphor-icons/react";
import { motion, MotionConfig } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { GITHUB, NAV } from "../lib/links";
import { ease } from "../lib/motion";
import { cn } from "../lib/utils";
import { Logo } from "./brand";

const SECTIONS = NAV.filter((n) => n.href.startsWith("/#")).map((n) => n.href.slice(2));

/** The landing section that crosses the middle of the screen. */
function useSection(path: string) {
  const [section, setSection] = useState("");
  useEffect(() => {
    setSection("");
    const seen = new IntersectionObserver(
      (entries) => entries.forEach(({ target, isIntersecting }) =>
        setSection((s) => (isIntersecting ? target.id : s === target.id ? "" : s))),
      { rootMargin: "-50% 0px -50% 0px" },
    );
    for (const id of SECTIONS) {
      const el = document.getElementById(id);
      if (el) seen.observe(el);
    }
    return () => seen.disconnect();
  }, [path]);
  return section;
}

export function Navbar() {
  const path = usePathname();
  const section = useSection(path);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState("");
  const current = path === "/" && section ? `/#${section}` : path;
  const mark = (href: string) => (href === current ? (href.includes("#") ? "location" : "page") : undefined);
  const lit = hovered || current;

  // The open menu covers the page, so the page behind it must not scroll or take focus.
  useEffect(() => {
    if (!open) return;
    const behind = document.querySelectorAll<HTMLElement>("main, footer");
    const wide = matchMedia("(min-width: 1024px)");
    const close = () => setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    behind.forEach((el) => (el.inert = true));
    document.documentElement.style.overflow = "hidden";
    addEventListener("keydown", key);
    wide.addEventListener("change", close);
    return () => {
      behind.forEach((el) => (el.inert = false));
      document.documentElement.style.overflow = "";
      removeEventListener("keydown", key);
      wide.removeEventListener("change", close);
    };
  }, [open]);

  return (
    <>
      <header className="fixed inset-x-4 top-4 z-40 lg:inset-x-0 lg:mx-auto lg:w-fit">
        <div className="bar">
          <Link href="/" className="rounded-lg px-2" aria-label="NoiseBisect home" onClick={() => setOpen(false)}><Logo /></Link>
          <MotionConfig reducedMotion="user">
            <nav aria-label="Main" className="hidden lg:flex" onPointerLeave={() => setHovered("")}>
              {NAV.map((n) => (
                <Link
                  key={n.href} href={n.href} aria-current={mark(n.href)} onPointerEnter={() => setHovered(n.href)}
                  className={cn("title-4 relative rounded-lg px-3 py-2 transition-colors", lit === n.href ? "text-bone" : "text-soft")}
                >
                  {lit === n.href && <motion.span layoutId="nav-pill" transition={{ duration: 0.5, ease }} className="absolute inset-0 rounded-lg bg-strong" />}
                  <span className="relative">{n.label}</span>
                </Link>
              ))}
            </nav>
          </MotionConfig>
          <a className="btn hidden! lg:inline-flex!" href={GITHUB}><GithubLogo aria-hidden size={20} />GitHub</a>
          <button type="button" className="toggle lg:hidden" aria-expanded={open} aria-controls="menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
            <i /><i />
          </button>
        </div>
      </header>
      {open && (
        <nav id="menu" aria-label="Main" className="menu" data-lenis-prevent>
          <ul className="grid gap-2">
            {NAV.map((n, i) => (
              <li key={n.href} style={{ animationDelay: `${i * 60}ms` }}>
                <Link href={n.href} aria-current={mark(n.href)} onClick={() => setOpen(false)} className={cn("heading-4 block py-2", mark(n.href) ? "text-bone" : "text-soft")}>
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
          <a className="btn" href={GITHUB}><GithubLogo aria-hidden size={20} />See the code on GitHub</a>
        </nav>
      )}
    </>
  );
}
