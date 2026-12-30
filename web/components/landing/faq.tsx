import { GithubLogo, Plus } from "@phosphor-icons/react";
import { GITHUB } from "../../lib/links";
import { Facts, Lede } from "./head";

/** Every number here is from the README. */
const QUESTIONS = [
  { q: "How is this different from git bisect?", a: "Git bisect trusts one pass or fail per commit. An AI agent can score differently on every run, so one unlucky run sends it to the wrong commit. NoiseBisect measures the noise first and repeats runs only where it is unsure." },
  { q: "How often does it find the right commit?", a: "In 68.4% of 500 simulated searches, against 41.2% for git bisect. In 103 of the 500 it stopped and reported that the drop could be noise. When it did name a commit, it was right 86% of the time." },
  { q: "What does a search cost?", a: "About 24 eval runs on average. Git bisect uses about 7 but is wrong more often. Testing every commit 20 times is right 98% of the time and takes 600 runs." },
  { q: "Can I trust the risk score on its own?", a: "Not yet. The model learned from 93 changes to one demo agent, and on 35 real commits from other projects it ranked regressions no better than guessing. Treat it as a hint. The search does not depend on it." },
  { q: "Does it block my pull requests?", a: "No. The GitHub Action leaves a comment with a risk and a reason for each changed prompt, tool or config file. You decide what to merge." },
  { q: "How does it know that a fix works?", a: "It runs the evals again with the new wording and compares the scores. A fix is recommended only if those runs confirm it. In the demo, five runs on the 8 related test cases went up by 62 points." },
  { q: "Where do my prompts go?", a: "When you run NoiseBisect yourself, the language model runs on your own computer through Ollama. The chat on this public site is different: it sends your question to a model hosted by Groq." },
  { q: "What do I need to try it?", a: "Nothing for the replay on this site. To run your own searches you need Docker and Ollama. The first live search can take hours on a small GPU, because every eval run is real. Finished runs are cached." },
];

const SCHEMA = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: QUESTIONS.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};

export function Faq() {
  return (
    <section id="questions" className="chapter duo">
      <Lede
        title="Fair questions, plain answers"
        foot={(
          <div className="grid gap-6">
            <Facts items={[
              { value: "86%", label: "right when it names a commit" },
              { value: "103", label: "of 500 searches ended with: this could be noise" },
            ]} />
            <a className="btn justify-self-start" href={GITHUB}><GithubLogo aria-hidden size={20} />Read the code and the data</a>
          </div>
        )}
      >
        What it does, what it costs, and where it still falls short. The scores on this page come from saved
        runs that you can open and check in the repository.
      </Lede>
      <div className="faq">
        {QUESTIONS.map(({ q, a }, i) => (
          <details key={q} name="faq" open={i === 0}>
            <summary>{q}<Plus aria-hidden size={20} /></summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(SCHEMA) }} />
    </section>
  );
}
