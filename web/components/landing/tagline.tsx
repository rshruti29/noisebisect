"use client";

import { useMotionValueEvent, useScroll } from "framer-motion";
import { useRef, useState } from "react";
import { cn } from "../../lib/utils";

const WORDS = "Your score just dropped. Know if it was bad luck, which commit did it, and which wording brings it back.".split(" ");

/** Words light up one by one while the text crosses the screen. */
export function Tagline() {
  const box = useRef<HTMLParagraphElement>(null);
  const [lit, setLit] = useState(0);
  const { scrollYProgress } = useScroll({ target: box, offset: ["start 0.8", "end 0.45"] });
  useMotionValueEvent(scrollYProgress, "change", (p) => setLit(Math.round(p * WORDS.length)));
  return (
    <section className="chapter tagline">
      <p ref={box}>{WORDS.map((w, i) => <span key={i} style={{ color: `color-mix(in oklch, #1a3fc0, #a82a08 ${(i / WORDS.length) * 100}%)` }} className={cn(i < lit && "on")}>{w} </span>)}</p>
    </section>
  );
}
