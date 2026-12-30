"use client";

import { MotionConfig } from "framer-motion";
import { Architecture, Evidence, FinalCall, Protection } from "../components/landing/closing";
import { Hero } from "../components/landing/hero";
import { Problem } from "../components/landing/problem";
import { SmoothScroll } from "../components/landing/smooth-scroll";
import { Bisect, Fix, Predict } from "../components/landing/stages";
import { useApi, type Benchmarks, type ModelReport, type Review } from "../lib/api";
import story from "../public/story.json";
import "./landing.css";

export default function Home() {
  const bench = useApi<Benchmarks>("/api/benchmarks");
  const model = useApi<ModelReport>("/api/model/metrics");
  const reviews = useApi<Review[]>("/api/prs");
  // The chapters follow one commit, so only its own review may be shown next to its diff.
  const review = reviews.data?.find((r) => r.id.startsWith(story.diff.sha));
  const reviewError = reviews.error || (reviews.data && !review ? "Not yet measured. Run: noisebisect review" : "");
  return (
    <MotionConfig reducedMotion="user">
      <SmoothScroll />
      <div className="landing">
        <Hero />
        <Problem bench={bench.data} error={bench.error} />
        <div id="how">
          <Predict review={review} error={reviewError} />
          <Bisect />
          <Fix review={review} error={reviewError} />
        </div>
        <Protection />
        <Evidence bench={bench.data} model={model.data} benchError={bench.error} modelError={model.error} />
        <Architecture />
        <FinalCall />
      </div>
    </MotionConfig>
  );
}
