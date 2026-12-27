"use client";

import { useEffect, useRef } from "react";

const COMMITS = 30;
const CULPRIT = 19;
const CYCLE = 9; // seconds: red until FIXED_AT, then green
const FIXED_AT = 5;

type Vec = [number, number, number];

/** Where the timeline is at t, from 0 (oldest commit) to 1 (newest). */
function curve(t: number): Vec {
  return [(t - 0.5) * 19, Math.sin(t * Math.PI * 2.3) * 1.1 + (t - 0.5) * 2.4, Math.cos(t * Math.PI * 1.7) * 3.4];
}

function glow(rgb: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fill.addColorStop(0, `rgba(${rgb},1)`);
  fill.addColorStop(0.18, `rgba(${rgb},0.55)`);
  fill.addColorStop(0.5, `rgba(${rgb},0.12)`);
  fill.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = fill;
  g.fillRect(0, 0, 128, 128);
  return c;
}

/** Decorative 3D commit timeline: one commit pulses red, then a fix turns it green. */
export function Timeline3D({ paused }: { paused: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const clock = useRef(0);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const sprites = { violet: glow("139,92,246"), cyan: glow("34,211,238"), red: glow("248,113,113"), green: glow("52,211,153") };
    const dust = Array.from({ length: 110 }, (_, i): Vec => {
      const r = (n: number) => ((Math.sin((i + 1) * n) * 43758.5453) % 1 + 1) % 1;
      return [(r(12.9) - 0.5) * 30, (r(78.2) - 0.5) * 14, (r(37.7) - 0.5) * 14];
    });
    const pointer = { x: 0, y: 0 };
    const look = { x: 0, y: 0 };
    let width = 0;
    let height = 0;
    let frame = 0;
    let last = 0;
    let visible = true;

    function draw() {
      const c = ctx!;
      const time = clock.current;
      const phase = time % CYCLE;
      const fixed = phase >= FIXED_AT;
      const narrow = width < 700;
      const yaw = Math.sin(time * 0.16) * 0.16 + look.x * 0.14;
      const pitch = 0.16 + look.y * 0.07;
      const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
      const zoom = narrow ? height * 0.75 : Math.max(width * 0.62, height * 0.8);
      const project = ([x, y, z]: Vec) => {
        const shifted = narrow ? x - 3 : x; // phones show the part with the guilty commit
        const rx = shifted * cy - z * sy;
        const rz = shifted * sy + z * cy;
        const ry = y * cp - rz * sp;
        const depth = Math.max(rz * cp + y * sp + 12.5, 1);
        return { x: width / 2 + (rx / depth) * zoom, y: height * 0.73 - (ry / depth) * zoom, scale: zoom / depth, near: Math.min(1, Math.max(0.15, 1.6 - depth / 14)) };
      };
      const stamp = (sprite: HTMLCanvasElement, p: { x: number; y: number }, r: number, alpha: number) => {
        c.globalAlpha = Math.max(0, Math.min(1, alpha));
        c.drawImage(sprite, p.x - r, p.y - r, r * 2, r * 2);
      };

      c.globalCompositeOperation = "source-over";
      c.clearRect(0, 0, width, height);
      c.globalCompositeOperation = "lighter";

      for (const d of dust) {
        const p = project(d);
        stamp(sprites.violet, p, p.scale * 0.05, p.near * 0.5);
      }

      c.strokeStyle = "rgb(139,92,246)";
      c.lineCap = "round";
      let from = project(curve(0));
      for (let i = 1; i <= 140; i++) {
        const to = project(curve(i / 140));
        for (const [w, a] of [[0.13, 0.1], [0.025, 0.75]]) {
          c.globalAlpha = a * to.near;
          c.lineWidth = Math.max(1, to.scale * w);
          c.beginPath();
          c.moveTo(from.x, from.y);
          c.lineTo(to.x, to.y);
          c.stroke();
        }
        from = to;
      }

      for (let i = 0; i < 46; i++) {
        const t = (i / 46 + time * (0.018 + (i % 5) * 0.004)) % 1;
        const [x, y, z] = curve(t);
        const spin = i * 2.4 + time * 0.8;
        const spread = 0.12 + (i % 4) * 0.09;
        const p = project([x, y + Math.cos(spin) * spread, z + Math.sin(spin) * spread]);
        stamp(i % 3 ? sprites.violet : sprites.cyan, p, p.scale * 0.1, p.near * Math.sin(t * Math.PI));
      }

      const nodes = Array.from({ length: COMMITS }, (_, i) => ({ i, ...project(curve(i / (COMMITS - 1))) }));
      for (const n of nodes.sort((a, b) => a.scale - b.scale)) {
        const guilty = n.i === CULPRIT;
        const pulse = 0.5 + 0.5 * Math.sin(time * 4.2);
        const sprite = !guilty ? sprites.violet : fixed ? sprites.green : sprites.red;
        const size = n.scale * (guilty ? 0.2 : 0.12);
        c.globalCompositeOperation = "lighter";
        stamp(sprite, n, size * (guilty ? 5 + (fixed ? 0 : pulse * 1.8) : 3.4), n.near);
        if (guilty) {
          // Rings: quick alarm rings while red, one wide wave when the fix lands.
          const wave = fixed ? Math.min(1, (phase - FIXED_AT) / 1.6) : (time * 0.7) % 1;
          c.strokeStyle = fixed ? "rgb(52,211,153)" : "rgb(248,113,113)";
          c.globalAlpha = (1 - wave) * 0.9;
          c.lineWidth = 2;
          c.beginPath();
          c.ellipse(n.x, n.y, size * (1 + wave * (fixed ? 11 : 4)), size * (1 + wave * (fixed ? 5 : 4)), 0, 0, Math.PI * 2);
          c.stroke();
        }
        c.globalCompositeOperation = "source-over";
        c.globalAlpha = 0.35 + n.near * 0.65;
        const ball = c.createRadialGradient(n.x - size * 0.35, n.y - size * 0.4, size * 0.05, n.x, n.y, size);
        ball.addColorStop(0, "#fff");
        ball.addColorStop(0.35, !guilty ? "#c4b5fd" : fixed ? "#6ee7b7" : "#fca5a5");
        ball.addColorStop(1, !guilty ? "#5b21b6" : fixed ? "#047857" : "#b91c1c");
        c.fillStyle = ball;
        c.beginPath();
        c.arc(n.x, n.y, size, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    }

    function tick(now: number) {
      clock.current += last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      look.x += (pointer.x - look.x) * 0.05;
      look.y += (pointer.y - look.y) * 0.05;
      draw();
      frame = requestAnimationFrame(tick);
    }

    function restart() {
      cancelAnimationFrame(frame);
      last = 0;
      if (visible && !paused && !still.matches) frame = requestAnimationFrame(tick);
      else draw();
    }

    const resize = new ResizeObserver(() => {
      const dpr = Math.min(devicePixelRatio, 1.75);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    });
    const onScreen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      restart();
    });
    const move = (e: PointerEvent) => {
      pointer.x = (e.clientX / innerWidth) * 2 - 1;
      pointer.y = (e.clientY / innerHeight) * 2 - 1;
    };
    resize.observe(canvas);
    onScreen.observe(canvas);
    still.addEventListener("change", restart);
    addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      onScreen.disconnect();
      still.removeEventListener("change", restart);
      removeEventListener("pointermove", move);
    };
  }, [paused]);

  return <canvas ref={ref} className="scene" aria-hidden="true" />;
}
