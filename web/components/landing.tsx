"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Benchmarks, Review } from "../lib/api";
import { percent } from "../lib/bisect";
import { noiseSummary } from "../lib/noise";

/** Pulls its child a little towards the mouse. CSS turns this off for reduced motion. */
export function Magnetic({ children }: { children: ReactNode }) {
  function pull(e: PointerEvent<HTMLSpanElement>) {
    if (e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${(e.clientX - box.left - box.width / 2) * 0.22}px`);
    e.currentTarget.style.setProperty("--my", `${(e.clientY - box.top - box.height / 2) * 0.3}px`);
  }
  function release(e: PointerEvent<HTMLSpanElement>) {
    e.currentTarget.style.removeProperty("--mx");
    e.currentTarget.style.removeProperty("--my");
  }
  return <span className="magnetic" onPointerMove={pull} onPointerLeave={release}><span>{children}</span></span>;
}

/** Real repeated runs of the last good commit and of the guilty one, on one axis. */
export function NoiseChart({ scores }: { scores: NonNullable<Benchmarks["noise_scores"]> }) {
  const { good, culprit } = scores;
  const { mean, std, lucky } = noiseSummary(good, culprit);
  const all = [...good, ...culprit];
  const low = Math.floor(Math.min(...all) * 20) / 20;
  const high = Math.ceil(Math.max(...all) * 20) / 20;
  const x = (i: number) => 60 + (i / (all.length - 1)) * 620;
  const y = (s: number) => 270 - ((s - low) / (high - low)) * 230;
  const split = (x(good.length - 1) + x(good.length)) / 2;
  return (
    <figure className="noise">
      <svg viewBox="0 0 700 330" role="img" aria-label={`Good commit scores: ${good.map((s) => percent(s)).join(", ")}. Guilty commit scores: ${culprit.map((s) => percent(s)).join(", ")}.`}>
        {[low, (low + high) / 2, high].map((t) => (
          <g key={t}>
            <line className="grid" x1="44" x2="692" y1={y(t)} y2={y(t)} />
            <text x="36" y={y(t) + 4} textAnchor="end">{percent(t)}</text>
          </g>
        ))}
        <rect className="band" x="44" width="648" y={y(mean + std)} height={y(mean - std) - y(mean + std)} />
        <line className="reference" x1="44" x2="692" y1={y(mean)} y2={y(mean)} />
        <line className="grid" x1={split} x2={split} y1="24" y2="282" />
        {all.map((s, i) => {
          const bad = i >= good.length;
          const beats = bad && s > mean;
          return (
            <g key={i} className={bad ? "run bad" : "run"} style={{ animationDelay: `${i * 70}ms` }}>
              {beats && <circle className="halo" cx={x(i)} cy={y(s)} r="15" />}
              {bad
                ? <rect x={x(i) - 6} y={y(s) - 6} width="12" height="12" rx="2" transform={`rotate(45 ${x(i)} ${y(s)})`} />
                : <circle cx={x(i)} cy={y(s)} r="7" />}
              <title>{`${bad ? "Guilty" : "Good"} commit, run ${(i % good.length) + 1}: ${percent(s, 1)}`}</title>
            </g>
          );
        })}
        <text x={(44 + split) / 2} y="312" textAnchor="middle">Last good commit</text>
        <text x={(split + 692) / 2} y="312" textAnchor="middle">Guilty commit</text>
      </svg>
      <figcaption>
        {lucky} of {culprit.length} runs of the guilty commit (circled) beat the good commit&apos;s average of{" "}
        {percent(mean, 1)}. Judge it on one of those and <code>git bisect</code> calls it good. The band is the
        good commit&apos;s normal noise, ±{(std * 100).toFixed(1)} points.
      </figcaption>
    </figure>
  );
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Which commits are still suspects after each round. Illustration only. */
const ROUNDS = [[1, 29], [15, 29], [15, 22], [19, 19]];

function Predict({ review }: { review?: Review }) {
  const risk = review?.risk;
  return (
    <>
      <svg viewBox="0 0 200 116" className="gauge" aria-hidden="true">
        <path d="M20 100a80 80 0 0 1 160 0" pathLength="100" />
        {risk != null && <path className="fill" d="M20 100a80 80 0 0 1 160 0" pathLength="100" strokeDasharray={`${risk * 100} 200`} />}
      </svg>
      <strong>{risk != null ? percent(risk) : "—"}</strong>
      <p>
        predicted risk for the demo&apos;s guilty change{review && <>, an edit to <code>{review.tool}</code></>}.
        {risk != null && risk < 0.5 && " Too low to stop it, which is why step two exists."}
      </p>
    </>
  );
}

function Narrow() {
  return (
    <>
      <div className="rounds" aria-hidden="true">
        {ROUNDS.map(([from, to], r) => (
          <div key={r} style={{ transitionDelay: `${r * 220}ms` }}>
            {Array.from({ length: 30 }, (_, i) => (
              <i key={i} className={i < from || i > to ? "" : from === to ? "guilty" : "suspect"} />
            ))}
          </div>
        ))}
      </div>
      <p>Illustration: each round of repeated runs clears more commits, until one is left.</p>
    </>
  );
}

function Fix({ review }: { review?: Review }) {
  const trial = review?.trials.find((t) => t.verified);
  if (!review || !trial) return <><strong>—</strong><p>{review ? "No fix passed the check." : "No review loaded."}</p></>;
  return (
    <>
      <div className="lift">
        {[{ name: "Broken", scores: review.broken_scores }, { name: "With the fix", scores: trial.scores }].map((s, i) => (
          <div key={s.name}>
            <b>{percent(mean(s.scores))}</b>
            <i className={i ? "good" : "guilty"} style={{ height: `${mean(s.scores) * 11}rem` }} />
            <span>{s.name}</span>
          </div>
        ))}
      </div>
      <p>
        Average score on the related test cases, {trial.scores.length} real runs each, p = {trial.p.toFixed(3)}.
      </p>
    </>
  );
}

const STEPS = [
  { title: "Predict", text: "A small model scores every prompt, tool or config change before anything runs. No LLM calls, so it costs nothing to ask." },
  { title: "Bisect", text: "If quality still drops, NoiseBisect first checks that the drop is real. Then it repeats runs only on the commits it is unsure about." },
  { title: "Fix", text: "A bot explains the guilty change and drafts a fix. It recommends the fix only when real eval runs confirm the score comes back." },
];

/** The panel stays pinned while the three steps scroll past it. */
export function HowItWorks({ review }: { review?: Review }) {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const items = [...(list.current?.children ?? [])];
    const seen = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(items.indexOf(e.target))),
      // On phones the pinned panel covers the top half, so switch steps lower down.
      { rootMargin: innerWidth <= 760 ? "-72% 0px -27% 0px" : "-55% 0px -44% 0px" },
    );
    items.forEach((i) => seen.observe(i));
    return () => seen.disconnect();
  }, []);
  return (
    <div className="pinned">
      <div className="stage glass">
        {[<Predict key="p" review={review} />, <Narrow key="n" />, <Fix key="f" review={review} />].map((art, i) => (
          <div key={i} className={i === active ? "art on" : "art"}>{art}</div>
        ))}
      </div>
      <ol ref={list}>
        {STEPS.map((s, i) => (
          <li key={s.title} className={i === active ? "on" : ""}><h3>{s.title}</h3><p>{s.text}</p></li>
        ))}
      </ol>
    </div>
  );
}

const BOXES = [
  { x: 20, y: 140, title: "Git history", text: "prompts, tools, config" },
  { x: 270, y: 20, title: "Risk model", text: "scores each change" },
  { x: 530, y: 20, title: "GitHub Action", text: "comments on the PR" },
  { x: 270, y: 140, title: "Bisect engine", text: "SPRT + probability" },
  { x: 530, y: 140, title: "Fix bot", text: "explains and repairs" },
  { x: 780, y: 140, title: "API + web app", text: "shows it live" },
  { x: 400, y: 270, title: "Eval runner", text: "repeats and caches runs" },
  { x: 660, y: 270, title: "Demo agent", text: "llama3.2 on Ollama" },
];
const WIRES = [
  "M220 158C245 158 245 54 270 54", "M220 174H270", "M470 54H530", "M370 88V140", "M470 174H530",
  "M730 174H780", "M370 208C370 245 460 235 460 270", "M630 208C630 245 540 235 540 270", "M600 304H660",
];

export function Architecture() {
  return (
    <div className="diagram glass" tabIndex={0} role="group" aria-label="Architecture diagram, scrolls sideways on small screens">
      <svg viewBox="0 0 1000 358" role="img" aria-label="Git history feeds the risk model and the bisect engine. The risk model comments on pull requests and can give the bisect a head start. The bisect engine and the fix bot both use the eval runner, which runs the demo agent. Results reach the web app through the API.">
        {WIRES.map((d) => <g key={d}><path className="wire" d={d} /><path className="flow" d={d} /></g>)}
        {BOXES.map((b) => (
          <g key={b.title} transform={`translate(${b.x} ${b.y})`}>
            <rect width="200" height="68" rx="14" />
            <text className="name" x="100" y="30" textAnchor="middle">{b.title}</text>
            <text x="100" y="50" textAnchor="middle">{b.text}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
