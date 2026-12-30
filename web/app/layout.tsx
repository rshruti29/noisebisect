import type { Metadata } from "next";
import { Geist_Mono, Manrope } from "next/font/google";
import type { ReactNode } from "react";
import { Footer } from "../components/footer";
import { Navbar } from "../components/navbar";
import { Threads } from "../components/threads";
import { SITE } from "../lib/links";
import "./globals.css";

const sans = Manrope({ subsets: ["latin"], variable: "--font-manrope" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

const title = "NoiseBisect: find the commit that made your AI worse";
const description = "NoiseBisect scores risky prompt and tool changes, finds the commit behind a quality drop despite noisy evals, and checks the fix with real runs.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: title, template: "%s | NoiseBisect" },
  description,
  openGraph: { title, description, siteName: "NoiseBisect", type: "website" },
  twitter: { card: "summary_large_image" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body id="top">
        <a href="#content" className="skip">Skip to content</a>
        <Threads />
        <Navbar />
        <main id="content">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
