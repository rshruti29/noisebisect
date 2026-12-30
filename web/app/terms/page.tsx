import type { Metadata } from "next";
import { GITHUB } from "../../lib/links";

export const metadata: Metadata = { title: "Terms", description: "What to expect from this site." };

export default function Terms() {
  return (
    <article className="chapter page-top legal">
      <h1>Terms</h1>
      <p>NoiseBisect is a proof of concept. This site shows saved results from one demo agent, and is provided as it is, without any warranty.</p>
      <h2>Results and answers</h2>
      <p>The risk scores are predictions and can be wrong. Chat answers come from an AI model and can be wrong too. Check them before you act on them.</p>
      <h2>Fair use</h2>
      <p>Each visitor can ask about ten chat questions a day. Please do not try to get around that limit.</p>
      <h2>Known limits</h2>
      <p>The project lists its <a href={`${GITHUB}#limitations`}>limitations</a> in the open.</p>
    </article>
  );
}
