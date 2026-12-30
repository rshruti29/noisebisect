"use client";

import { motion, useMotionValueEvent, useScroll } from "framer-motion";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { request, type Review } from "../../lib/api";
import { applyEvent, initialView, percent, type Recording, type View } from "../../lib/bisect";
import { ease, onView, rise } from "../../lib/motion";
import story from "../../public/story.json";
import { Loading, Skeleton } from "../ui/skeleton";
import { Facts, Lede } from "./head";

const { diff } = story;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

type Props = { review?: Review; error: string };

/** 01: the real guilty diff, with the risk the model gave it. */
export function Predict({ review, error }: Props) {
  const risk = review?.risk;
  return (
    <section className="chapter duo">
      <Lede
        step="Step 1: Predict" title="Score every change before it runs"
        foot={<Facts items={[{ value: "0", label: "LLM calls to score a change" }, { value: "93", label: "labeled changes it learned from" }]} />}
      >
        A small model scores every prompt, tool and config change before anything runs. It is a first hint, and it is
        honest about being one: here it rated the change that broke the agent as low risk.
      </Lede>
      <motion.figure {...onView} variants={rise} className="panel slab">
        <figcaption><code>{diff.sha}</code> {diff.message}<span className="sm:ml-auto">{diff.path}</span></figcaption>
        <pre>
          <span className="ctx">{`"${diff.tool}",`}</span>
          <del>{`"${diff.before}",`}</del>
          <ins>{`"${diff.after}",`}</ins>
        </pre>
        <div className="risk">
          {review || error ? <strong className="num">{risk != null ? percent(risk) : "—"}</strong> : <Loading label="Loading risk"><Skeleton className="h-9 w-20" /></Loading>}
          <div className="meter" aria-hidden="true"><i style={{ width: percent(risk ?? 0) }} /></div>
          <p>
            Predicted risk{review && review.reasons.length > 0 && <>, because {review.reasons.join(", ")}</>}.
            {risk != null && risk < 0.5 && <> <b>The model missed this one.</b> That is why there is a step two.</>}
            {error && ` ${error}`}
          </p>
        </div>
      </motion.figure>
    </section>
  );
}

/** One column per commit: its height is the suspicion, the marks below it are the eval runs. */
export function Columns({ view }: { view: View }) {
  const guilty = view.job?.report?.culprit;
  const most = Math.max(8, ...view.scores.map((s) => s.length));
  return (
    <ol className="columns" aria-label="Suspicion of each commit, oldest first">
      {view.commits.map((c, i) => (
        <li key={c.sha} className={i === guilty ? "guilty" : i === view.testing ? "trial" : ""} title={`${c.sha.slice(0, 7)} ${c.message}: ${percent(view.suspicion[i], 1)} suspicion, ${view.scores[i].length} runs`}>
          <span className="shaft"><i style={{ transform: `scaleY(${Math.max(view.suspicion[i], 0.012)})` }} /></span>
          <span className="runs">{Array.from({ length: most }, (_, r) => <b key={r} className={r < view.scores[i].length ? "on" : ""} />)}</span>
        </li>
      ))}
    </ol>
  );
}

/** 02: scrolling plays the recorded search. Every column, run and percentage comes from the recording. */
export function Bisect() {
  const track = useRef<HTMLElement>(null);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => {
    request<Recording>("/replay.json", undefined, "").then(setRecording, () => setFailed(true));
  }, []);

  const views = useMemo(() => {
    if (!recording) return [];
    const all: View[] = [initialView(recording.job.commits)];
    for (const e of recording.events) all.push(applyEvent(all[all.length - 1], e));
    all.push(applyEvent(all[all.length - 1], { seq: recording.events.length, event: "closed", data: recording.job }));
    return all;
  }, [recording]);

  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  // The last tenth of the scroll holds the result still, so it can be read.
  const toStep = (p: number) => Math.min(views.length - 1, Math.max(0, Math.floor((p / 0.9) * views.length)));
  useMotionValueEvent(scrollYProgress, "change", (p) => setStep(toStep(p)));
  useEffect(() => setStep(toStep(scrollYProgress.get())), [views]); // eslint-disable-line react-hooks/exhaustive-deps

  const view = views[Math.min(step, views.length - 1)];
  const report = view?.job?.report;
  const guilty = report?.culprit;
  const top = view ? Math.max(...view.suspicion) : 0;
  const shown = view && (guilty ?? view.testing);
  return (
    <section ref={track} className="chapter bisect">
      <div className="bisect-pin"><div className="tile">
        <div className="head">
          <h2><span className="step">Step 2: Bisect</span>Search the history, noise included</h2>
          <p className="lead">First it checks that the drop is real. Then it repeats runs only where it is unsure. Scroll to play a real search.</p>
        </div>
        {view ? (
          <>
            <p className={guilty != null ? "bisect-now done" : "bisect-now"}>
              {shown != null ? (
                <><code>{view.commits[shown].sha.slice(0, 7)}</code> {guilty != null ? "is guilty" : "on trial"}, “{view.commits[shown].message}”</>
              ) : view.noise ? view.log[view.log.length - 1] : "Measuring the noise on the first and last commit"}
            </p>
            <Columns view={view} />
            <div className="readout"><dl>
              <div><dt>Top suspect</dt><dd className="num">{percent(top)}</dd></div>
              <div><dt>Eval runs used</dt><dd className="num">{view.runsUsed}</dd></div>
              <div><dt>Noise</dt><dd className="num">{view.noise ? `±${(view.noise.good_std * 100).toFixed(1)}` : "—"}</dd></div>
              <div><dt>Drop</dt><dd className="num">{view.noise ? `${(view.noise.drop * 100).toFixed(1)} pts` : "—"}</dd></div>
              </dl>
              <Link className="btn quiet" href="/bisect?job=replay">Open the full replay</Link>
            </div>
          </>
        ) : failed ? <p className="note">The recording could not be loaded.</p> : (
          <Loading label="Loading the recorded bisect" className="grid gap-6">
            <Skeleton className="h-7 w-2/3" /><Skeleton className="h-[36vh] w-full" /><Skeleton className="h-16 w-1/2" />
          </Loading>
        )}
      </div></div>
    </section>
  );
}

export function Runs({ name, scores, tone }: { name: string; scores: number[]; tone: string }) {
  return (
    <div className={`fix-runs ${tone}`}>
      <strong className="num">{percent(mean(scores))}</strong>
      <span>{name}</span>
      <div aria-label={`Runs: ${scores.map((s) => percent(s)).join(", ")}`} role="img">
        {scores.map((s, i) => (
          <motion.i key={i} initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ delay: i * 0.06, duration: 0.7, ease }} style={{ height: percent(s) }} />
        ))}
      </div>
    </div>
  );
}

/** 03: the guilty wording is struck out and the verified wording replaces it. */
export function Fix({ review, error }: Props) {
  const trial = review?.trials.find((t) => t.verified);
  return (
    <section className="chapter duo">
      <Lede
        step="Step 3: Fix" title="Repair the wording, then prove it"
        foot={trial && <Facts items={[{ value: `+${(trial.gain * 100).toFixed(1)}`, label: "points on the related test cases" }, { value: trial.p.toFixed(3), label: "p value, so luck is unlikely" }]} />}
      >
        A bot drafts the smallest edit and runs the evals again with the new wording. You only see a fix when those real
        runs confirm it.
      </Lede>
      <motion.div {...onView} variants={rise} className="panel fix-proof">
        <p className="struck"><s>{diff.after}</s></p>
        {review ? (
          <p className="mended">{review.fix ? review.fix.snippet : "No fix passed the check."}</p>
        ) : error ? <p className="note">{error}</p> : (
          <Loading label="Loading the fix" className="grid gap-3"><Skeleton className="h-6 w-full" /><Skeleton className="h-6 w-2/3" /><Skeleton className="h-48 w-full" /></Loading>
        )}
        {review && trial && (
          <>
            <div className="fix-pair">
              <Runs name="with the guilty wording" scores={review.broken_scores} tone="broken" />
              <Runs name="with the new wording" scores={trial.scores} tone="healed" />
            </div>
            <p className="muted">
              Average score on the related test cases, {trial.scores.length} runs each, p = {trial.p.toFixed(3)}.{" "}
              <Link href="/reviews">Read the review</Link>
            </p>
          </>
        )}
      </motion.div>
    </section>
  );
}
