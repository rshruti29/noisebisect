/** The hero's search over 30 commits: seconds at which each window starts, narrowing to commit 19. */
const STEPS: [number, number, number][] = [
  [0, 0, 29],
  [1.3, 15, 29],
  [2, 15, 22],
  [2.6, 19, 22],
  [3.1, 19, 20],
  [3.6, 19, 19],
];

export const ENDS_AT = 4.2;

/** First and last commit still under suspicion after `time` seconds. */
export function windowAt(time: number): [number, number] {
  const [, lo, hi] = STEPS.findLast(([from]) => from <= time) ?? STEPS[0];
  return [lo, hi];
}
