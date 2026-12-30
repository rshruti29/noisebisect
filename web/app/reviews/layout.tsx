import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Commit reviews",
  description: "Read why a commit made the demo agent worse, and the fix that real eval runs confirmed.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
