import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Live demo",
  description: "Watch NoiseBisect search 30 commits for one hidden regression. Every score is from a real eval run.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
