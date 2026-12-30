"use client";

import { motion } from "framer-motion";
import type { Benchmarks } from "../../lib/api";
import { percent } from "../../lib/bisect";
import { onView, stagger } from "../../lib/motion";
import { noiseSummary } from "../../lib/noise";
import { Loading, Skeleton } from "../ui/skeleton";
import { Facts, Lede } from "./head";

type Scores = NonNullable<Benchmarks["noise_scores"]>;

/** Real repeated runs of the last good commit and the guilty one, on one shared scale. */
function Field({ scores: { good, culprit } }: { scores: Scores }) {
  const { mean, std } = noiseSummary(good, culprit);
  const all = [...good, ...culprit];
  const low = Math.floor(Math.min(...all) * 20) / 20 - 0.025;
  const high = Math.ceil(Math.max(...all) * 20) / 20 + 0.07; // room for the headings
  const up = (s: number) => `${((s - low) / (high - low)) * 100}%`;
  const label = (name: string, xs: number[]) => `${name}: ${xs.map((s) => percent(s, 1)).join(", ")}.`;
  return (
    <>
      <div className="field" role="img" aria-label={`${label("Last good commit", good)} ${label("Guilty commit", culprit)}`}>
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
      <p className="muted">
        Every dot is one real run. Dashed line: good average, {percent(mean, 1)}. Shaded: normal noise. Ringed: runs of
        the guilty commit that look healthy.
      </p>
    </>
  );
}

export function Problem({ bench, error }: { bench: Benchmarks | null; error: string }) {
  const scores = bench?.noise_scores;
  const noise = scores && noiseSummary(scores.good, scores.culprit);
  return (
    <section className="chapter duo">
      <Lede
        title="AI quality can drop without throwing an error"
        foot={noise && (
          <Facts items={[
            { value: `${noise.lucky} of ${scores.culprit.length}`, label: "runs of the guilty commit beat the good average" },
            { value: `±${(noise.std * 100).toFixed(1)}`, label: "points of noise when nothing changed" },
          ]} />
        )}
      >
        Prompts, tools and models change every week. A worse answer still looks like success, and the score moves by
        itself. Plain git bisect trusts one run per commit. Land on a lucky one, and it clears the guilty commit and
        blames another.
      </Lede>
      <div className="tile field-wrap">
        {scores
          ? <Field scores={scores} />
          : error || bench
            ? <p className="note">{error || "Not yet measured. Run: noisebisect bench"}</p>
            : (
              <Loading label="Loading eval scores" className="field-loading">
                {Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="size-6 rounded-full" />)}
              </Loading>
            )}
      </div>
    </section>
  );
}
