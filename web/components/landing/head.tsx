"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { onView, rise, stagger } from "../../lib/motion";
import { cn } from "../../lib/utils";

type HeadProps = { step?: string; title: string; className?: string; children?: ReactNode };

/** Section heading with an optional step name and lead text. */
export function Head({ step, title, className, children }: HeadProps) {
  return (
    <motion.div {...onView} variants={stagger} className={cn("head", className)}>
      <motion.h2 variants={rise}>{step && <span className="step">{step}</span>}{title}</motion.h2>
      {children && <motion.p variants={rise} className="lead">{children}</motion.p>}
    </motion.div>
  );
}

/** The deep tile that opens a section: heading on top, `foot` at the bottom. */
export function Lede({ foot, ...head }: HeadProps & { foot?: ReactNode }) {
  return <div className="tile deep lede"><Head {...head} />{foot}</div>;
}

export function Facts({ items }: { items: { value: string; label: string }[] }) {
  return <dl className="facts">{items.map((f) => <div key={f.label}><dt>{f.label}</dt><dd className="num">{f.value}</dd></div>)}</dl>;
}
