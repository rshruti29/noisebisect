import type { Metadata } from "next";
import { GITHUB } from "../../lib/links";

export const metadata: Metadata = { title: "Privacy", description: "What this site does with your data." };

export default function Privacy() {
  return (
    <article className="chapter page-top legal">
      <h1>Privacy</h1>
      <p>This site has no accounts, no adverts and no analytics, and its code sets no cookies.</p>
      <h2>The chat</h2>
      <p>When you ask a question on the reviews page, your question is sent to <a href="https://groq.com">Groq</a>, which hosts the model that answers. This site does not store your question. Please do not enter private information.</p>
      <p>To keep the chat available for everyone, the server counts questions per network address. The count stays in memory and is cleared every day.</p>
      <h2>Hosting</h2>
      <p>The site is hosted by <a href="https://vercel.com">Vercel</a>, which may keep technical logs, such as network addresses, to run its service.</p>
      <h2>Questions</h2>
      <p>Open an issue on <a href={`${GITHUB}/issues`}>GitHub</a>. Issues are public.</p>
    </article>
  );
}
