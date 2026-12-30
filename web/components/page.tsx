"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";
import "../app/landing.css";
import "../app/pages.css";

/** Gives an app page the chapter look of the landing page. */
export function Page({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user"><div className="landing page">{children}</div></MotionConfig>;
}
