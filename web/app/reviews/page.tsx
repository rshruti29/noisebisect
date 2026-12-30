"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Runs } from "../../components/landing/stages";
import { Page } from "../../components/page";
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
      <h2>Ask about this change</h2>
      <div className="ask">
        <input aria-label="Question" required maxLength={4000} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Why is this risky?" />
        <button className="btn" disabled={busy}>{busy ? "Thinking…" : "Ask"}</button>
      </div>
      {DEMO && <p className="muted">Answers come from an AI model hosted by Groq and can be wrong. Do not enter private information.</p>}
      <p aria-live="polite" className="answer">{answer}</p>
    </form>
  );
}

function Summary({ review: r }: { review: Review }) {
  return (
    <div className="summary">
      <div className="panel">
        <h2>{r.tool || r.path}</h2>
        <p className="muted"><code>{r.id.slice(0, 7)}</code> · {r.path}</p>
        <p>{r.explanation}</p>
      </div>
      <div className="panel risk">
        <strong className="num">{r.risk === null ? "—" : percent(r.risk)}</strong>
        <div>
          <div className="meter mb-4" aria-hidden="true"><i style={{ width: percent(r.risk ?? 0) }} /></div>
          <p>Regression risk{r.risk === null && ", not yet measured"}</p>
          {r.reasons.length > 0 && <ul>{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
        </div>
      </div>
    </div>
  );
}

function Fix({ review: r }: { review: Review }) {
  const proof = r.trials.find((t) => t.verified);
  const rewrite = r.fix?.kind === "rewrite";
  return (
    <section className={r.trials.length > 0 ? "chapter duo more" : "chapter more"}>
      <div className={r.trials.length > 0 ? "tile deep fix-text" : "tile fix-text"}>
        <h2>{r.fix ? (rewrite ? "Verified fix: new wording" : "Verified fix: restore the old text") : "No verified fix found"}</h2>
        {r.fix && <p className="mended">{r.fix.snippet}</p>}
      </div>
      {r.trials.length > 0 && (
        <div className="panel fix-proof">
          {proof && r.broken_scores.length > 0 && (
            <div className="fix-pair">
              <Runs name="before the fix" scores={r.broken_scores} tone="broken" />
              <Runs name="with the fix" scores={proof.scores} tone="healed" />
            </div>
          )}
          <table>
            <thead><tr><th>Fix tried</th><th>Change in score</th><th>p value</th><th>Runs</th><th>Verified</th></tr></thead>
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
        </div>
      )}
    </section>
  );
}

export default function Reviews() {
  const { data, error } = useApi<Review[]>("/api/prs");
  const [picked, setPicked] = useState("");
  useEffect(() => setPicked(new URLSearchParams(location.search).get("id") ?? ""), []);
  const current = data?.find((r) => r.id === picked) ?? data?.[0];
  return (
    <Page>
      <section className="chapter page-top">
        <h1 className="head">Commit reviews</h1>
        {error && <p role="alert" className="error">{error}</p>}
        {!data && !error && (
          <Loading label="Loading reviews" className="summary">
            <div className="grid gap-4"><Skeleton className="h-9 w-1/2" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></div>
            <Skeleton className="h-48 w-full" />
          </Loading>
        )}
        {data?.length === 0 && <p className="note">No reviews yet. Make one with <code>noisebisect review --commit SHA</code>.</p>}
        {data && data.length > 1 && (
          <div className="picks">
            {data.map((r) => (
              <button key={r.id} className="btn quiet" aria-pressed={r === current} onClick={() => setPicked(r.id)}>
                {r.tool || r.path} {r.id.slice(0, 7)}
              </button>
            ))}
          </div>
        )}
        {current && <Summary review={current} />}
      </section>
      {current && <Fix key={`fix-${current.id}`} review={current} />}
      {current && <section className="chapter more"><div className="tile"><Chat key={current.id} reviewId={current.id} /></div></section>}
    </Page>
  );
}
