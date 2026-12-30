import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Results",
  description: "How often NoiseBisect finds the right commit, what it costs, and how the risk model scores, weak results included.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
