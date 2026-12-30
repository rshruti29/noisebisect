"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const COUNT = 26;
const STEP = 14; // pixels between two points of a thread
const LEFT = [30, 74, 214];
const RIGHT = [236, 84, 44];

/** Colour from blue to coral by way of violet, so the middle never turns grey. */
const colour = (t: number) => LEFT.map((c, i) => Math.round(c + (RIGHT[i] - c) * t + [10, -20, 40][i] * Math.sin(Math.PI * t))).join();

/**
 * Runs of an eval as threads behind the page. They wander apart where scores are noisy and pull together
 * into one line on the way down. They fade behind text. Drawn from the scroll position alone, so nothing moves on its own.
 */
export function Threads() {
  const ref = useRef<HTMLCanvasElement>(null);
  const path = usePathname();
  useEffect(() => {
    const el = ref.current!;
    const g = el.getContext("2d")!;
    let frame = 0;
    function draw() {
      frame = 0;
      const { clientWidth: w, clientHeight: h } = el;
      const scale = Math.min(devicePixelRatio, 2);
      if (el.width !== Math.round(w * scale) || el.height !== Math.round(h * scale)) {
        el.width = Math.round(w * scale);
        el.height = Math.round(h * scale);
      }
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.clearRect(0, 0, w, h);
      const end = document.documentElement.scrollHeight;
      const top = scrollY;
      const middle = (y: number) => w * (0.5 + 0.42 * Math.sin(y / 620 + 0.6));
      // Wide and narrow in turn, and narrower overall towards the end of the page.
      const spread = (y: number) => w * (0.03 + 0.2 * (1 - (0.75 * y) / end) * (0.5 + 0.5 * Math.cos(y / 430)));
      const x = (i: number, y: number) =>
        middle(y) + spread(y) * ((i / (COUNT - 1) - 0.5) * 1.5 + 0.3 * Math.sin(y / (150 + ((i * 37) % 90)) + i * 2.4));
      for (let i = 0; i < COUNT; i++) {
        const rgb = colour(i / (COUNT - 1));
        g.beginPath();
        for (let y = -STEP; y <= h + STEP; y += STEP) g.lineTo(x(i, top + y), y);
        g.strokeStyle = `rgba(${rgb},0.5)`;
        g.lineWidth = 1.2;
        g.stroke();
        // One bead per run, fixed to its place on the page.
        g.fillStyle = `rgba(${rgb},0.8)`;
        const gap = 260 + ((i * 53) % 140);
        for (let y = Math.floor(top / gap) * gap + ((i * 97) % gap); y < top + h; y += gap) {
          g.beginPath();
          g.arc(x(i, y), y - top, 2.5, 0, 7);
          g.fill();
        }
      }
      // Strong where one section passes into the next, faint where there is text to read.
      const joins = Array.from(document.querySelectorAll("main section"), (section) => section.getBoundingClientRect().top);
      const [faint, reach] = w < 768 ? [0.12, 72] : [0.25, 120]; // phone text fills the whole width
      const mask = g.createLinearGradient(0, 0, 0, h);
      for (let i = 0; i <= 60; i++) {
        const far = Math.min(...joins.map((join) => Math.abs(join - (h * i) / 60)));
        const near = Math.min(1, Math.max(0, (reach - far) / (reach * 0.75)));
        mask.addColorStop(i / 60, `rgba(0,0,0,${faint + (1 - faint) * near * near * (3 - 2 * near)})`);
      }
      g.globalCompositeOperation = "destination-in";
      g.fillStyle = mask;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "source-over";
    }
    const ask = () => {
      frame ||= requestAnimationFrame(draw);
    };
    const size = new ResizeObserver(ask); // the page grows when its data arrives
    size.observe(document.body);
    size.observe(el);
    addEventListener("scroll", ask, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      removeEventListener("scroll", ask);
    };
  }, [path]);
  return <canvas ref={ref} aria-hidden="true" className="threads" />;
}
