"use client";

import { useEffect, useRef, useState } from "react";
import { request } from "../lib/api";
import { percent, type Commit, type Recording } from "../lib/bisect";
import { ENDS_AT, windowAt } from "../lib/search";
import saved from "../public/demo/benchmarks.json";

const { commit_means: MEANS, culprit: GUILTY } = saved;
const LOW = Math.min(...MEANS);
const HIGH = Math.max(...MEANS);
type Rgb = [number, number, number];
/** Healthy commits, the guilty one, and the later ones that inherit its damage. */
const DAY: Record<"cold" | "hot" | "warm", Rgb> = { cold: [24, 66, 205], hot: [205, 32, 4], warm: [176, 58, 36] };
const NIGHT: typeof DAY = { cold: [150, 187, 255], hot: [255, 107, 61], warm: [255, 190, 160] };

/** Same scatter on every visit. `y` is bell shaped, so each commit is densest at its real average. */
const DOTS = (() => {
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bell = () => Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
  return MEANS.map(() => Array.from({ length: 130 }, () => ({ x: next() - 0.5, y: bell(), at: next() * 6.3, glow: 0.35 + next() * 0.65 })));
})();

const ease = (from: number, to: number, dt: number, speed: number) => from + (to - from) * (1 - Math.exp(-dt * speed));

/**
 * The 30 demo commits, each at its real average score. The scatter around it is drawn, not measured.
 * `search` narrows down to the guilty commit once, then the pointer makes nearby commits noisy again.
 * Without it the noise simply settles.
 */
export function History({ search = false, night = false, play = 0, onRange }: { search?: boolean; night?: boolean; play?: number; onRange?: (first: number, last: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef(-1);
  const wake = useRef(() => {});
  const [commits, setCommits] = useState<Commit[]>([]);
  const [tip, setTip] = useState({ i: 0, left: 0, on: false });

  useEffect(() => {
    if (search) request<Recording>("/replay.json", undefined, "").then((r) => setCommits(r.job.commits), () => {});
  }, [search]);

  useEffect(() => {
    const el = canvas.current!;
    const g = el.getContext("2d")!;
    const paint = night ? NIGHT : DAY;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bands = MEANS.map(() => ({ calm: 0, lit: 1 }));
    const edge = { lo: 0, hi: MEANS.length };
    let hot = 0;
    let time = 0;
    let last = 0;
    let frame = 0;
    let left = -1;

    function draw(now: number) {
      const dt = still ? 99 : Math.min((now - last) / 1000, 0.2);
      last = now;
      time += dt;
      const { width, height } = el;
      const scale = width / el.clientWidth;
      const band = width / MEANS.length;
      const done = time >= (search ? ENDS_AT : 0.8);
      const [lo, hi] = search ? windowAt(time) : [0, MEANS.length - 1];
      if (hi - lo + 1 !== left) {
        left = hi - lo + 1;
        onRange?.(lo, hi);
      }
      hot = ease(hot, done ? 1 : 0, dt, 5);
      edge.lo = ease(edge.lo, lo, dt, 9);
      edge.hi = ease(edge.hi, hi + 1, dt, 9);
      let busy = !done || hot < 0.99;
      g.clearRect(0, 0, width, height);

      bands.forEach((b, i) => {
        const inside = i >= lo && i <= hi;
        const near = done && !still && pointer.current >= 0 ? Math.max(0, 1 - Math.abs(pointer.current - i - 0.5) / 3) : 0;
        const calm = done ? 1 - near : inside ? 0 : 1;
        b.calm = ease(b.calm, calm, dt, done ? 3 : 5);
        b.lit = ease(b.lit, done ? 0.9 : inside ? 1 : 0.25, dt, 5);
        if (Math.abs(b.calm - calm) > 0.004 || near > 0) busy = true;

        const guilty = i === GUILTY ? hot : 0;
        const end = i === GUILTY ? paint.hot : i > GUILTY ? paint.warm : paint.cold;
        g.fillStyle = `rgb(${paint.cold.map((c, n) => c + (end[n] - c) * hot)})`;
        const lit = Math.max(b.lit, guilty);
        const y0 = height * (0.24 + 0.52 * ((HIGH - MEANS[i]) / (HIGH - LOW)));
        const spread = height * (0.05 + 0.11 * (1 - b.calm));
        const size = 2 * scale;
        const bar = 3 * scale;
        for (const d of DOTS[i]) {
          const drift = still ? 0 : Math.sin(time * 1.7 + d.at) * 0.35 * (1 - b.calm);
          g.globalAlpha = d.glow * lit;
          g.fillRect((i + 0.5 + d.x * 0.72) * band, y0 + (d.y + drift) * spread, size, size);
        }
        g.globalAlpha = b.calm * lit;
        g.fillRect((i + 0.14) * band, y0 - bar / 2, band * 0.72, bar);
      });

      if (search && hot < 0.99 && left < MEANS.length) {
        g.fillStyle = `rgb(${paint.cold})`;
        g.globalAlpha = 0.6 * (1 - hot);
        for (const x of [edge.lo, edge.hi]) g.fillRect(Math.min(x * band, width - scale), 0, scale, height);
      }
      frame = busy ? requestAnimationFrame(draw) : 0;
    }

    const start = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    let seen = false;
    const sight = new IntersectionObserver(([e]) => ((seen = e.isIntersecting) ? start() : stop()), { threshold: 0.2 });
    const size = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 2);
      el.width = el.clientWidth * scale;
      el.height = el.clientHeight * scale;
      if (seen) start();
    });
    wake.current = () => seen && start();
    size.observe(el);
    sight.observe(el);
    return () => {
      stop();
      size.disconnect();
      sight.disconnect();
    };
  }, [search, night, play, onRange]);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    pointer.current = x * MEANS.length;
    wake.current();
    const i = Math.min(MEANS.length - 1, Math.max(0, Math.floor(pointer.current)));
    setTip({ i, left: Math.min(Math.max(8, x * box.width - 136), box.width - 280), on: true });
  }
  function leave() {
    pointer.current = -1;
    setTip((t) => ({ ...t, on: false }));
  }

  const commit = commits[tip.i];
  return (
    <div className="history">
      <canvas
        ref={canvas} role="img"
        aria-label={`Average score of ${MEANS.length} commits. It stays near ${percent(HIGH)} until commit ${GUILTY + 1}, then falls to about ${percent(LOW)}.`}
        {...(search && { onPointerMove: point, onPointerLeave: leave, onPointerCancel: leave })}
      />
      {commit && (
        <div aria-hidden="true" className={tip.on ? "history-tip on" : "history-tip"} style={{ transform: `translateX(${tip.left}px)` }}>
          {commit.message}
          <span><code>{commit.sha.slice(0, 7)}</code> scored {percent(MEANS[tip.i], 1)}</span>
        </div>
      )}
    </div>
  );
}
