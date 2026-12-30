"use client";

import { Architecture, Evidence, FinalCall, Protection } from "../components/landing/closing";
import { Faq } from "../components/landing/faq";
import { Hero } from "../components/landing/hero";
import { Problem } from "../components/landing/problem";
import { Bisect, Fix, Predict } from "../components/landing/stages";
import { Tagline } from "../components/landing/tagline";
import { Page } from "../components/page";
import { useApi, type Benchmarks, type ModelReport, type Review } from "../lib/api";
import story from "../public/story.json";

export default function Home() {
  const bench = useApi<Benchmarks>("/api/benchmarks");
  const model = useApi<ModelReport>("/api/model/metrics");
  const reviews = useApi<Review[]>("/api/prs");
  // The steps follow one commit, so only its own review may be shown next to its diff.
  const review = reviews.data?.find((r) => r.id.startsWith(story.diff.sha));
  const reviewError = reviews.error || (reviews.data && !review ? "Not yet measured. Run: noisebisect review" : "");
  return (
    <Page>
      <Hero />
      <Problem bench={bench.data} error={bench.error} />
      <div id="how">
        <Predict review={review} error={reviewError} />
        <Bisect />
        <Fix review={review} error={reviewError} />
      </div>
      <Tagline />
      <Protection />
      <Evidence bench={bench.data} model={model.data} benchError={bench.error} modelError={model.error} />
      <Architecture />
      <Faq />
      <FinalCall />
    </Page>
  );
}
