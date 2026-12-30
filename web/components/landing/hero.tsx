"use client";

import { ArrowClockwise, ArrowRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { percent } from "../../lib/bisect";
import saved from "../../public/demo/benchmarks.json";
import story from "../../public/story.json";
import { History } from "../history";

const accuracy = (method: string) => percent(saved.rows.find((r) => r.method.startsWith(method))!.accuracy);

/** The one action of the page. The same button opens and closes it. */
export function WatchBisect() {
  return <Link className="btn" href="/bisect?job=replay">Watch a real bisect<ArrowRight aria-hidden size={20} className="go" /></Link>;
}

export function Hero() {
  const [left, setLeft] = useState(30);
  const [play, setPlay] = useState(0);
  return (
    <section className="hero">
      <div className="hero-text">
        <h1 className="md:heading-2 lg:heading-1">
          <span>Catch AI regressions</span>
          <span>before your users do.</span>
        </h1>
        <div className="hero-pitch">
          <p className="lead">
            NoiseBisect finds the commit that made your LLM app worse. It measures the noise first, instead of
            trusting one lucky run.
          </p>
          <WatchBisect />
          <p className="caption-1 text-soft">
            In {saved.rows[0].trials} simulated searches it named the right commit {accuracy("noisebisect")} of the time.
            Plain git bisect managed {accuracy("git bisect")}.
          </p>
        </div>
      </div>
      <History search play={play} onLeft={setLeft} />
      <div className="hero-foot">
        <span>30 commits at their real average scores. The scatter and the search steps are illustrative.</span>
        {left > 1
          ? <span className="py-2 text-ink">{left} commits under suspicion</span>
          : (
            <span className="flex flex-wrap items-center gap-x-6">
              <span className="text-signal-ink"><code>{story.diff.sha}</code> is guilty</span>
              <button type="button" className="replay-btn" onClick={() => setPlay(play + 1)}><ArrowClockwise aria-hidden size={16} />Search again</button>
            </span>
          )}
      </div>
    </section>
  );
}
