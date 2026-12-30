"use client";

import { Pause, Play } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { GITHUB } from "../../lib/links";
import { GitHubMark } from "../brand";
import type { Phase } from "./scene";

const Scene = dynamic(() => import("./scene"), { ssr: false });

const PHASES: { id: Phase; label: string }[] = [
  { id: "search", label: "Searching 30 commits" },
  { id: "found", label: "Guilty commit found" },
  { id: "fixed", label: "Fix lands" },
];

/** False without a real GPU: software rendering is too slow to be worth showing. */
function hasWebGL(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

export function Hero() {
  const [paused, setPaused] = useState(false);
  const [phase, setPhase] = useState<Phase>("search");
  const [ready, setReady] = useState(false);
  const onLost = useCallback(() => setReady(false), []);
  // The 3D code is heavy, so it loads only once the text is on screen and the browser is idle.
  useEffect(() => {
    if (!hasWebGL()) return;
    const start = () => setReady(true);
    if (!("requestIdleCallback" in window)) {
      const timer = setTimeout(start, 300);
      return () => clearTimeout(timer);
    }
    const idle = requestIdleCallback(start, { timeout: 1500 });
    return () => cancelIdleCallback(idle);
  }, []);

  return (
    <section className="hero-chapter">
      <div className="hero-scene" aria-hidden="true">{ready && <Scene paused={paused} onPhase={setPhase} onLost={onLost} />}</div>
      <h1>
        <span>Catch AI</span>
        <span>regressions</span>
        <span>before your users do.</span>
      </h1>
      <div className="hero-foot">
        <div className="hero-pitch">
          <p>
            Predict risky AI changes before they ship. Track down the commit behind a performance drop with
            noise-aware statistical bisection. For teams building LLM apps and agents.
          </p>
          <div className="actions">
            <Link className="btn btn-peach" href="/bisect?job=replay">Explore the live demo</Link>
            <a className="btn btn-line" href={GITHUB}><GitHubMark />View on GitHub</a>
          </div>
        </div>
        {ready && (
          <div className="hero-key">
            <ul aria-label="What the animation shows">
              {PHASES.map((p) => <li key={p.id} data-phase={p.id} className={p.id === phase ? "on" : ""}>{p.label}</li>)}
            </ul>
            <button type="button" className="motion-toggle" onClick={() => setPaused(!paused)} aria-label={paused ? "Play animation" : "Pause animation"}>
              {paused ? <Play aria-hidden size={18} /> : <Pause aria-hidden size={18} />}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
