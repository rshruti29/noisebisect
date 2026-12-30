"use client";

import { ArrowClockwise, ArrowRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { percent } from "../../lib/bisect";
import saved from "../../public/demo/benchmarks.json";
import story from "../../public/story.json";
import { History } from "../history";
import { Facts } from "./head";

const row = (method: string) => saved.rows.find((r) => r.method === method)!;
const ours = row("noisebisect");

/** The one action of the page. The same button opens and closes it. */
export function WatchBisect() {
  return <Link className="btn" href="/bisect?job=replay">Watch a real bisect<ArrowRight aria-hidden size={20} className="go" /></Link>;
}

export function Hero() {
  const [[lo, hi], setRange] = useState([0, saved.commit_means.length - 1]);
  const [play, setPlay] = useState(0);
  const onRange = useCallback((from: number, to: number) => setRange([from, to]), []);
  const found = lo === hi;
  return (
    <section className="hero">
      <div className="hero-text">
        <div className="hero-pitch">
          <h1 className="md:heading-2 xl:heading-1">
            <span>Catch AI regressions</span>
            <span>before your users do.</span>
          </h1>
          <p className="lead">
            NoiseBisect finds the commit that made your LLM app worse. It measures the noise first, instead of
            trusting one lucky run, then proves the fix with real evals.
          </p>
          <WatchBisect />
        </div>
        <div className="versus glass">
          <Facts items={[
            { value: percent(ours.accuracy), label: "of searches name the right commit" },
            { value: percent(row("git bisect (1 run)").accuracy), label: "with plain git bisect" },
          ]} />
        </div>
      </div>
      <History search play={play} onRange={onRange} />
      <div className="hero-foot">
        <span>30 commits at their real average scores. The scatter and the search steps are illustrative.</span>
        {found ? (
          <span className="flex flex-wrap items-center gap-x-6">
            <span><code className="bad-ink">{story.diff.sha}</code> made the score drop</span>
            <button type="button" className="replay-btn" onClick={() => setPlay(play + 1)}><ArrowClockwise aria-hidden size={16} />Search again</button>
          </span>
        ) : <span>{hi - lo + 1} commits still under suspicion</span>}
      </div>
    </section>
  );
}
