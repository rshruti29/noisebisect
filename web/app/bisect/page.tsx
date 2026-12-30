"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Columns } from "../../components/landing/stages";
import { Page } from "../../components/page";
import { Loading, Skeleton } from "../../components/ui/skeleton";
import { DEMO, request, useApi, WS, type Review } from "../../lib/api";
import { applyEvent, initialView, percent, replayDelay, type BisectEvent, type Job, type Recording, type View } from "../../lib/bisect";

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

const REPLAY = "replay"; // ?job=replay plays the saved recording and needs no API

export default function BisectPage() {
  const [jobId, setJobId] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [budget, setBudget] = useState(120);
  const [plays, setPlays] = useState(0);
  const reviews = useApi<Review[]>("/api/prs").data;

  useEffect(() => setJobId(DEMO ? REPLAY : new URLSearchParams(location.search).get("job") ?? ""), []);

  useEffect(() => {
    if (jobId !== REPLAY) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    request<Recording>("/replay.json", undefined, "").then(
      ({ job, events }) => {
        if (stopped) return;
        setView(initialView(job.commits));
        const all: BisectEvent[] = [...events, { seq: events.length, event: "closed", data: job }];
        const play = (i: number) => {
          if (i === all.length) return;
          timer = setTimeout(() => {
            setView((v) => v && applyEvent(v, all[i]));
            play(i + 1);
          }, replayDelay(all[i].event));
        };
        play(0);
      },
      () => !stopped && setError("The recording could not be loaded."),
    );
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [jobId, plays]);

  useEffect(() => {
    if (!jobId || jobId === REPLAY) return;
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    function connect() {
      socket = new WebSocket(`${WS}/ws/bisect/${jobId}`);
      socket.onopen = () => setError("");
      socket.onmessage = (m: MessageEvent<string>) => {
        const event = JSON.parse(m.data) as BisectEvent;
        if (event.event === "closed") stopped = true;
        setView((v) => v && applyEvent(v, event));
      };
      socket.onclose = () => {
        if (stopped) return;
        setError("Connection lost. Trying again…");
        retry = setTimeout(connect, 2000);
      };
    }

    request<Job>(`/api/bisect/${jobId}`).then(
      (job) => {
        if (stopped) return;
        setView(initialView(job.commits));
        connect();
      },
      (e: Error) => setError(e.message),
    );
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, [jobId]);

  function replay() {
    setError("");
    setView(null);
    history.replaceState(null, "", `?job=${REPLAY}`);
    setJobId(REPLAY);
    setPlays((n) => n + 1);
  }

  async function start(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const { job_id } = await request<{ job_id: string }>("/api/bisect/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo: "demo", budget }),
      });
      history.replaceState(null, "", `?job=${job_id}`);
      setView(null);
      setJobId(job_id);
    } catch (err) {
      setError(err instanceof TypeError ? "The API is not running. Start it with: noisebisect serve" : (err as Error).message);
    }
  }

  const replaying = jobId === REPLAY;
  const running = !replaying && view !== null && view.job === null;
  const report = view?.job?.report;
  const culprit = report?.culprit != null ? view?.commits[report.culprit] : undefined;
  const reviewed = culprit && reviews?.some((r) => r.id === culprit.sha);
  return (
    <Page>
      <section className="chapter page-top">
        <div className="head">
          <h1>{DEMO ? "Bisect replay" : "Live bisect"}</h1>
          <p className="lead">Demo agent, 30 commits, one hidden regression. A taller column means a more likely culprit.</p>
        </div>
        <form onSubmit={start} className="controls">
          {!DEMO && <label>
            Most eval runs{" "}
            <input type="number" min={16} max={500} required value={budget} onChange={(e) => setBudget(e.target.valueAsNumber || 0)} />
          </label>}
          {!DEMO && <button className="btn" disabled={running}>{running ? "Running…" : "Start"}</button>}
          <button type="button" className={DEMO ? "btn" : "btn quiet"} disabled={running} onClick={replay}>
            {replaying ? "Play again" : "Watch a replay"}
          </button>
        </form>
        {replaying && (
          <p className="muted">
            Replay of a finished bisect, sped up. Every score is from a real eval run of the demo agent.
            {DEMO && <> To run a live bisect, <a href="https://github.com/rshruti29/noisebisect#try-it">install NoiseBisect</a> on your own computer.</>}
          </p>
        )}
        <p role="alert" className="error">{error || view?.job?.error}</p>
        {jobId && !view && !error && (
          <Loading label="Loading the bisect" className="mt-8 grid gap-6">
            <Skeleton className="h-6 w-2/3" /><Skeleton className="h-[36vh] w-full" /><Skeleton className="h-16 w-1/2" />
          </Loading>
        )}
        {view && (
          <div className="panel replay">
            <p role="status" className={culprit ? "bisect-now done" : "bisect-now"}>
              {!view.job && (view.testing === null ? "Measuring…" : <>Testing <code>{view.commits[view.testing].sha.slice(0, 7)}</code>…</>)}
              {view.job?.status === "failed" && "The bisect failed."}
              {report?.status === "within_noise" && "Not a real regression: the drop is within noise."}
              {culprit && report && (
                <>
                  {report.status === "culprit_found" ? "Culprit: " : "Budget spent. Best guess: "}
                  <code>{culprit.sha.slice(0, 7)}</code> {culprit.message} ({percent(report.confidence)} confident)
                  {reviewed && <> · <Link href={`/reviews?id=${culprit.sha}`}>See why, and the fix</Link></>}
                </>
              )}
            </p>
            <Columns view={view} />
            <div className="readout"><dl>
              <div><dt>eval runs used</dt><dd className="num">{view.runsUsed}</dd></div>
              <div>
                <dt>score of the good commit, with its noise</dt>
                <dd className="num">{view.noise ? `${percent(view.noise.good_mean)} ± ${(view.noise.good_std * 100).toFixed(1)}` : "—"}</dd>
              </div>
              <div>
                <dt>drop{view.noise && `, 95% interval ${(view.noise.drop_ci[0] * 100).toFixed(1)} to ${(view.noise.drop_ci[1] * 100).toFixed(1)}`}</dt>
                <dd className="num">{view.noise ? `${(view.noise.drop * 100).toFixed(1)} points` : "—"}</dd>
              </div>
            </dl></div>
            <details>
              <summary>Show values</summary>
              <table>
                <thead><tr><th>Commit</th><th>Suspicion</th><th>Runs</th><th>Mean score</th></tr></thead>
                <tbody>
                  {view.commits.map((c, i) => (
                    <tr key={c.sha}>
                      <td><code>{c.sha.slice(0, 7)}</code> {c.message}</td>
                      <td>{percent(view.suspicion[i], 1)}</td>
                      <td>{view.scores[i].length}</td>
                      <td>{view.scores[i].length ? percent(mean(view.scores[i]), 1) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </div>
        )}
      </section>
      {view && view.log.length > 0 && (
        <section className="chapter more">
          <div className="tile">
            <h2>Log</h2>
            <ol className="log">{view.log.map((line, i) => <li key={i}>{line}</li>)}</ol>
          </div>
        </section>
      )}
    </Page>
  );
}
