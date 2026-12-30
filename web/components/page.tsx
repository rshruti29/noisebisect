"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";
import "../app/site.css";
import { SmoothScroll } from "./smooth-scroll";

/** Every page: the shared look, smooth scrolling and reduced-motion support. */
export function Page({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user"><SmoothScroll /><div className="site">{children}</div></MotionConfig>;
}
