// Statistical tests workshop — the SPC picture (GAP_AUDIT_9 J14): one SVG
// control chart per panel (center line, ±3σ limits, points beyond the limits or
// tripping a run rule in the danger colour) and, for capability, the histogram
// with the specification limits and the normal fits. Modest SVG like the
// variability chart; Graph Builder stays the publication-plot path.

import type { CapabilityResult } from "../../../lib/api/statsTestsSpc";
import { phaseLabel, phaseSpans } from "../../../lib/spcChartGeometry";
import { appliedCaption } from "../../../lib/spcFrozenMatch";
import type { SpcDisplay } from "../../../lib/statsTestsResultsSpc";
import ControlPanel, { extent, H, PAD, tick, W } from "./SpcControlPanel";
import SpcExportButton from "./SpcExportButton";

const pdf = (x: number, mu: number, s: number): number => Math.exp(-0.5 * ((x - mu) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));

function CapabilityHistogram({ r }: { r: CapabilityResult }) {
  const { edges, counts } = r.histogram;
  const width = edges[1] - edges[0];
  const total = counts.reduce((a, b) => a + b, 0);
  const specs = [r.lsl, r.usl, r.target].filter((v): v is number => v != null);
  const [x0, x1] = extent([...edges, ...specs]);
  const dens = counts.map((c) => c / (total * width));
  const topCurve = Math.max(pdf(r.mean, r.mean, Math.min(r.within.sigma, r.overall.sigma)), ...dens);
  const y1 = topCurve * 1.08;
  const sx = (v: number) => PAD.l + ((v - x0) / (x1 - x0)) * (W - PAD.l - PAD.r);
  const sy = (v: number) => PAD.t + (1 - v / y1) * (H - PAD.t - PAD.b);
  const curve = (s: number) => Array.from({ length: 81 }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / 80;
    return `${i === 0 ? "M" : "L"}${sx(x).toFixed(1)},${sy(pdf(x, r.mean, s)).toFixed(1)}`;
  }).join(" ");
  const line = (v: number | null, label: string, color: string, dash?: string) => v == null ? null : (
    <g key={label}>
      <line x1={sx(v)} x2={sx(v)} y1={PAD.t} y2={H - PAD.b} stroke={color} strokeDasharray={dash} strokeWidth={1.5} />
      <text x={sx(v)} y={PAD.t + 9} fontSize={9} textAnchor="middle" fill={color}>{label}</text>
    </g>
  );
  return (
    <figure style={{ margin: "0 0 8px" }}>
      <figcaption className="qzk-field-lbl">Histogram with specification limits and normal fits (solid: overall, dashed: within)</figcaption>
      <svg role="img" aria-label="Capability histogram" viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", maxWidth: W, display: "block" }}>
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="var(--border-strong)" />
        {dens.map((d, i) => (
          <rect key={i} x={sx(edges[i])} y={sy(d)} width={Math.max(0, sx(edges[i + 1]) - sx(edges[i]) - 1)} height={H - PAD.b - sy(d)}
            fill="var(--accent-soft)" stroke="var(--accent)" />
        ))}
        <path d={curve(r.overall.sigma)} fill="none" stroke="var(--text)" />
        <path d={curve(r.within.sigma)} fill="none" stroke="var(--text-dim)" strokeDasharray="4 3" />
        {line(r.lsl, "LSL", "var(--danger)")}
        {line(r.usl, "USL", "var(--danger)")}
        {line(r.target, "T", "var(--warn)", "3 3")}
        {[x0 + (x1 - x0) * 0.06, (x0 + x1) / 2, x1 - (x1 - x0) * 0.06].map((v, i) => (
          <text key={i} x={sx(v)} y={H - 8} fontSize={9} textAnchor="middle" fill="var(--text-faint)">{tick(v)}</text>
        ))}
      </svg>
      {r.normality_p != null && r.normality_p < 0.05 && (
        <div className="qzk-ds-meta" style={{ color: "var(--warn)" }}>
          Shapiro-Wilk p = {tick(r.normality_p)}: the data look non-normal, so the normal-fit indices and ppm are unreliable.
        </div>
      )}
    </figure>
  );
}

export default function SpcView({ spc }: { spc: SpcDisplay }) {
  if (spc.kind !== "chart") return <CapabilityHistogram r={spc.result} />;
  const { result } = spc;
  const legend = phaseSpans(result.phases).map((s) => s.phase);
  return (
    <>
      {legend.length > 0 && (
        <div className="qzk-ds-meta" data-testid="spc-phase-legend" style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 4 }}>
          {legend.map((ph) => (
            <span key={ph}><span aria-hidden style={{ display: "inline-block", width: 10, height: 10, marginRight: 4, opacity: 0.5,
              background: ph === "I" ? "var(--accent)" : ph === "II" ? "var(--warn)" : "var(--text-faint)" }} />{phaseLabel(ph, result.limits_mode)}</span>
          ))}
        </div>
      )}
      {result.limits_mode === "frozen" && result.limit_set && <div className="qzk-ds-meta" data-testid="spc-limits-caption" style={{ marginBottom: 4 }}>{appliedCaption(result.limit_set)}</div>}
      {result.panels.map((p) => <ControlPanel key={p.name} panel={p} names={spc.pointNames} phases={result.phases} />)}
      {result.chart !== "ewma" && result.chart !== "cusum" && <SpcExportButton result={result} names={spc.pointNames} />}
    </>
  );
}
