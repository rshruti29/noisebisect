export type NoiseSummary = {
  mean: number;
  std: number;
  /** Runs of the guilty commit that scored above the good commit's average. */
  lucky: number;
};

export function noiseSummary(good: number[], culprit: number[]): NoiseSummary {
  const mean = good.reduce((a, b) => a + b, 0) / good.length;
  const std = Math.sqrt(good.reduce((a, b) => a + (b - mean) ** 2, 0) / (good.length - 1));
  return { mean, std, lucky: culprit.filter((s) => s > mean).length };
}
