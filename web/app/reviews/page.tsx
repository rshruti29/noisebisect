"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loading, Skeleton } from "../../components/ui/skeleton";
import { API, DEMO, useApi, type Review } from "../../lib/api";
import { percent } from "../../lib/bisect";

function Chat({ reviewId }: { reviewId: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setAnswer("");
    try {
      const res = await fetch(`${API}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, review_id: reviewId }),
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { detail?: unknown } | null;
        setAnswer(typeof body?.detail === "string" ? body.detail : `No answer (${res.status}).`);
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const parts = (buffer + value).split("\n\n");
        buffer = parts.pop() ?? "";
        for (const part of parts) {
          if (part.startsWith("event: done")) continue;
          const text = JSON.parse(part.slice(part.indexOf("data: ") + 6)) as string;
          setAnswer((a) => a + text);
        }
      }
    } catch {
      setAnswer(DEMO ? "No answer. Please try again later." : "No answer. Check that the API is running.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send}>
      <h3>Ask about this change</h3>
      <div className="row">
        <input aria-label="Question" required maxLength={4000} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Why is this risky?" />
        <button disabled={busy}>{busy ? "Thinking…" : "Ask"}</button>
      </div>
      {DEMO && <p className="muted">Answers come from an AI model hosted by Groq and can be wrong. Do not enter private information.</p>}
      <p aria-live="polite" className="answer">{answer}</p>
    </form>
  );
}

function Detail({ review: r }: { review: Review }) {
  return (
    <article className="card">
      <h2>{r.tool || r.path} <code>{r.id.slice(0, 7)}</code></h2>
      <p className="muted">{r.path} · regression risk {r.risk === null ? "not yet measured" : percent(r.risk)}</p>
      <p>{r.explanation}</p>
      {r.reasons.length > 0 && <ul>{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
      <h3>{r.fix ? (r.fix.kind === "rewrite" ? "Verified fix: new wording" : "Verified fix: restore the old text") : "No verified fix found"}</h3>
      {r.fix && <pre>{r.fix.snippet}</pre>}
      {r.trials.length > 0 && (
        <table>
          <thead><tr><th>Fix tried</th><th>Change in score</th><th>p-value</th><th>Runs</th><th>Verified</th></tr></thead>
          <tbody>
            {r.trials.map((t) => (
              <tr key={t.kind}>
                <td>{t.kind}</td>
                <td>{t.gain >= 0 ? "+" : ""}{(t.gain * 100).toFixed(1)} points</td>
                <td>{t.p.toFixed(3)}</td>
                <td>{t.scores.length}</td>
                <td>{t.verified ? "yes" : "no"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Chat key={r.id} reviewId={r.id} />
    </article>
  );
}

export default function Reviews() {
  const { data, error } = useApi<Review[]>("/api/prs");
  const [picked, setPicked] = useState("");
  useEffect(() => setPicked(new URLSearchParams(location.search).get("id") ?? ""), []);
  const current = data?.find((r) => r.id === picked) ?? data?.[0];
  return (
    <>
      <h1>Commit reviews</h1>
      {error && <p role="alert" className="error">{error}</p>}
      {!data && !error && (
        <Loading label="Loading reviews" className="card grid gap-4">
          <Skeleton className="h-7 w-56" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-20 w-full" /><Skeleton className="h-11 w-full" />
        </Loading>
      )}
      {data?.length === 0 && <p>No reviews yet. Make one with <code>noisebisect review --commit SHA</code>.</p>}
      {data && data.length > 1 && (
        <div className="row">
          {data.map((r) => (
            <button key={r.id} className="chip" aria-pressed={r === current} onClick={() => setPicked(r.id)}>
              {r.tool || r.path} {r.id.slice(0, 7)}
            </button>
          ))}
        </div>
      )}
      {current && <Detail review={current} />}
    </>
  );
}
