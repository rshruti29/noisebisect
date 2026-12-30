"use client";

import { motion } from "framer-motion";
import type { Benchmarks } from "../../lib/api";
import { percent } from "../../lib/bisect";
import { onView, rise, stagger } from "../../lib/motion";
import { noiseSummary } from "../../lib/noise";
import { Loading, Skeleton } from "../ui/skeleton";
import { Head } from "./head";

type Scores = NonNullable<Benchmarks["noise_scores"]>;

/** Real repeated runs of the last good commit and the guilty one, on one shared scale. */
function Field({ scores: { good, culprit } }: { scores: Scores }) {
  const { mean, std, lucky } = noiseSummary(good, culprit);
  const all = [...good, ...culprit];
  const low = Math.floor(Math.min(...all) * 20) / 20 - 0.025;
  const high = Math.ceil(Math.max(...all) * 20) / 20 + 0.07; // room for the headings
  const up = (s: number) => `${((s - low) / (high - low)) * 100}%`;
  const label = (name: string, xs: number[]) => `${name}: ${xs.map((s) => percent(s, 1)).join(", ")}.`;
  return (
    <>
      <div className="panel field" role="img" aria-label={`${label("Last good commit", good)} ${label("Guilty commit", culprit)}`}>
        <div className="field-band" style={{ bottom: up(mean - std), height: `${((2 * std) / (high - low)) * 100}%` }} />
        <div className="field-mean" style={{ bottom: up(mean) }} />
        {[{ name: "Last good commit", xs: good, bad: false }, { name: "Guilty commit", xs: culprit, bad: true }].map(({ name, xs, bad }) => (
          <motion.div key={name} {...onView} variants={stagger} className={bad ? "field-half bad" : "field-half"}>
            <h3>{name}</h3>
            {xs.map((s, i) => (
              <motion.i
                key={i}
                variants={{ hidden: { opacity: 0, scale: 0 }, shown: { opacity: 1, scale: 1 } }}
                className={bad && s > mean ? "run lucky" : "run"}
                style={{ left: `${((i + 0.5) / xs.length) * 100}%`, bottom: up(s) }}
                title={`Run ${i + 1}: ${percent(s, 1)}`}
              >
                <b>{percent(s)}</b>
              </motion.i>
            ))}
          </motion.div>
        ))}
      </div>
      <p className="muted mt-3">
        Dashed line: good average, {percent(mean, 1)}. Shaded: normal noise, ±{(std * 100).toFixed(1)} points.
      </p>
      <motion.div {...onView} variants={rise} className="punch">
        <strong className="num">{lucky} of {culprit.length}</strong>
        <p>
          runs of the guilty commit (ringed) beat the good commit&apos;s average. Plain <code>git bisect</code> trusts one
          run per commit. Land on one of those, and it clears the guilty commit and blames another.
        </p>
      </motion.div>
    </>
  );
}

export function Problem({ bench, error }: { bench: Benchmarks | null; error: string }) {
  return (
    <section className="chapter duo">
      <Head title="AI quality can drop without throwing an error">
        Prompts, tools and models change every week. A worse answer still looks like success, and the score moves by
        itself. Here is one agent, same tests, run again and again.
      </Head>
      <div>
      {bench?.noise_scores
        ? <Field scores={bench.noise_scores} />
        : error || bench
          ? <p className="note">{error || "Not yet measured. Run: noisebisect bench"}</p>
          : (
            <Loading label="Loading eval scores" className="panel field-loading">
              {Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="size-6 rounded-full" />)}
            </Loading>
          )}
      </div>
    </section>
  );
}
