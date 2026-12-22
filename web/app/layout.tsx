import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "NoiseBisect",
  description: "Catch AI regressions before your users do.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>
          <Link href="/" className="brand">NoiseBisect</Link>
          <nav aria-label="Main">
            <Link href="/bisect">Live bisect</Link>
            <Link href="/reviews">Reviews</Link>
            <Link href="/model">Results</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
