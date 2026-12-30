"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";
import { SmoothScroll } from "./smooth-scroll";

/** Every page: smooth scrolling and reduced-motion support. */
export function Page({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user"><SmoothScroll />{children}</MotionConfig>;
}
