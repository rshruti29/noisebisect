import type { ReactNode } from "react";

/** Horizontal bars with one number each. */
export function Bars({ rows }: { rows: { label: string; value: number; text: string; ours?: boolean }[] }) {
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.label} className={r.ours ? "ours" : ""} title={`${r.label}: ${r.text}`}>
          <span>{r.label}</span>
          <span className="track">
            <i style={{ width: `${(r.value / max) * 100}%` }} />
            <b>{r.text}</b>
          </span>
        </li>
      ))}
    </ul>
  );
}

type Point = { x: number; y: number; label: string };
type Props = {
  title: string;
  points: Point[];
  xLabel: string;
  yLabel: string;
  xTicks: { at: number; text: string }[];
  y: [number, number];
  line?: boolean;
  highlight?: number;
  reference?: { from: [number, number]; to: [number, number]; text: string };
};

const W = 560;
const H = 272;
const PAD = { left: 52, right: 20, top: 20, bottom: 56 };

/** Dots or a line on one pair of axes, with hover text and a table of the same values. */
export function Plot({ title, points, xLabel, yLabel, xTicks, y, line, highlight, reference }: Props) {
  const xs = xTicks.map((t) => t.at);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const px = (v: number) => PAD.left + ((v - x0) / (x1 - x0)) * (W - PAD.left - PAD.right);
  const py = (v: number) => H - PAD.bottom - ((v - y[0]) / (y[1] - y[0])) * (H - PAD.top - PAD.bottom);
  const flat = reference?.from[1] === reference?.to[1];
  const yTicks = [0, 1, 2, 3, 4].map((i) => y[0] + ((y[1] - y[0]) * i) / 4);
  return (
    <figure>
      <svg className="plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {yTicks.map((t) => (
          <g key={t}>
            <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={py(t)} y2={py(t)} />
            <text x={PAD.left - 8} y={py(t) + 4} textAnchor="end">{`${Math.round(t * 100)}%`}</text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t.at} x={px(t.at)} y={H - PAD.bottom + 24} textAnchor="middle">{t.text}</text>
        ))}
        <text x={(W + PAD.left) / 2} y={H - 6} textAnchor="middle">{xLabel}</text>
        {reference && (
          <>
            <line
              className="reference"
              x1={px(reference.from[0])} y1={py(reference.from[1])}
              x2={px(reference.to[0])} y2={py(reference.to[1])}
            />
            {/* A flat line is labelled under its end, a slanted one beside its middle. */}
            <text
              textAnchor="end"
              x={flat ? px(reference.to[0]) : px((reference.from[0] + reference.to[0]) / 2) - 8}
              y={flat ? py(reference.to[1]) + 18 : py((reference.from[1] + reference.to[1]) / 2) - 8}
            >
              {reference.text}
            </text>
          </>
        )}
        {line && (
          <polyline className="line" points={points.map((p) => `${px(p.x)},${py(p.y)}`).join(" ")} />
        )}
        {points.map((p, i) => (
          <g key={i} className={i === highlight ? "dot bad" : line ? "dot quiet" : "dot"}>
            <circle className="hit" cx={px(p.x)} cy={py(p.y)} r="12" />
            <circle className="mark" cx={px(p.x)} cy={py(p.y)} r="4.5" />
            <title>{p.label}</title>
          </g>
        ))}
      </svg>
      <Table summary="Show values" head={[xLabel, yLabel]}>
        {points.map((p, i) => (
          <tr key={i}><td colSpan={2}>{p.label}</td></tr>
        ))}
      </Table>
    </figure>
  );
}

export function Table({ summary, head, children }: { summary: string; head: string[]; children: ReactNode }) {
  return (
    <details>
      <summary>{summary}</summary>
      <table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </details>
  );
}
