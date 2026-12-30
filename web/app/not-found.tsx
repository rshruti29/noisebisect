import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <section className="chapter page-top head mb-0!">
      <h1>This page is not in the history</h1>
      <p className="lead">The address may be mistyped, or the page has moved.</p>
      <Link className="btn justify-self-start" href="/">Back to the start</Link>
    </section>
  );
}
