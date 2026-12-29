"use client";

import { useEffect, useState } from "react";

/** The public site has no Python API: pages read saved results and the chat runs in app/api/chat. */
export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
export const API = DEMO ? "" : process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
export const WS = API.replace(/^http/, "ws");

export type Metrics = {
  roc_auc: number;
  pr_auc: number;
  precision_at_10: number;
  brier: number;
  base_rate: number;
  n: number;
};

export type ModelReport = {
  chosen: string;
  models: Record<string, Record<"unseen_mutation_type" | "random_folds", Metrics>>;
  real: Metrics | null;
  pr_curve: { recall: number; precision: number }[];
  calibration: { predicted: number; actual: number }[];
  confusion: [[number, number], [number, number]];
};

export type Benchmarks = {
  runs_per_commit: number;
  culprit: number;
  commit_means: number[];
  rows: { method: string; accuracy: number; mean_runs: number; trials: number }[];
  /** Real repeated runs of the last good commit and of the culprit. Missing in older files. */
  noise_scores?: { good: number[]; culprit: number[] };
};

export type Review = {
  id: string;
  path: string;
  tool: string;
  risk: number | null;
  reasons: string[];
  explanation: string;
  broken_scores: number[];
  trials: { kind: string; scores: number[]; gain: number; p: number; verified: boolean }[];
  fix: { kind: string; snippet: string } | null;
};

export async function request<T>(path: string, init?: RequestInit, base = API): Promise<T> {
  const res = await fetch(base + path, init);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    throw new Error(typeof body?.detail === "string" ? body.detail : `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

/** Loads once. `data` stays null until loaded; `error` says why it did not. */
export function useApi<T>(path: string): { data: T | null; error: string } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const url = DEMO ? `/demo/${path.split("/").pop()}.json` : path;
    request<T>(url).then(setData, (e: Error) =>
      setError(DEMO ? "The saved results could not be loaded." : e instanceof TypeError ? "The API is not running. Start it with: noisebisect serve" : e.message),
    );
  }, [path]);
  return { data, error };
}
