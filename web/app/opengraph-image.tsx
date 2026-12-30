import { ImageResponse } from "next/og";
import saved from "../public/demo/benchmarks.json";

export const alt = "NoiseBisect: find the commit that made your AI worse";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const LOW = Math.min(...saved.commit_means);
const HIGH = Math.max(...saved.commit_means);

/** The real average score of each commit, with the guilty one in colour. */
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", padding: 64, background: "linear-gradient(160deg, #8fbcff, #d9e2ff 45%, #ffc3a6)", color: "#10204d" }}>
        <div style={{ display: "flex", fontSize: 60, lineHeight: 1.1, width: 800 }}>Find the commit that made your AI worse</div>
        <div style={{ display: "flex", height: 240 }}>
          {saved.commit_means.map((m, i) => (
            <div key={i} style={{ width: 26, height: 8, marginRight: 9, marginTop: 200 * ((HIGH - m) / (HIGH - LOW)), background: i === saved.culprit ? "#de340e" : i > saved.culprit ? "#d65c3c" : "#2456e6" }} />
          ))}
        </div>
        <div style={{ display: "flex", fontSize: 30 }}>NoiseBisect</div>
      </div>
    ),
    size,
  );
}
