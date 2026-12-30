"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { onView, rise, stagger } from "../../lib/motion";

/** Section heading with an optional step name and lead text. */
export function Head({ step, title, children }: { step?: string; title: string; children?: ReactNode }) {
  return (
    <motion.div {...onView} variants={stagger} className="head">
      <motion.h2 variants={rise}>{step && <span className="step">{step}</span>}{title}</motion.h2>
      {children && <motion.p variants={rise} className="lead">{children}</motion.p>}
    </motion.div>
  );
}
