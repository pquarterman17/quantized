// One control-chart panel as SVG (GAP_AUDIT_9 J14, gap audit 3.2): the centre line (stepped when it
// follows the subgroup size), STEPPED ±3σ limits, the points (a singleton's dispersion point is blank),
// signals in the danger colour, and a baseline's phases as shaded spans with a vertical boundary.
// The phase wording is in the legend above the panels (SpcView), so no text sits on the data.

import type { SpcPanel } from "../../../lib/api/statsTestsSpc";
import { brokenPath, limitRange, phaseSpans, stepPath } from "../../../lib/spcChartGeometry";

export const W = 460;
export const PAD = { l: 44, r: 10, t: 10, b: 22 };
export const H = 150;

const fin = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

export function extent(xs: (number | null)[]): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const v of xs) if (fin(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!(lo < Infinity)) return [-1, 1];
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.06;
  return [lo - pad, hi + pad];
}

export const tick = (v: number): string => String(Number(v.toPrecision(5)));

export function Frame({ y0, y1, children, label }: { y0: number; y1: number; children: React.ReactNode; label: string }) {
  const sy = (v: number) => PAD.t + (1 - (v - y0) / (y1 - y0)) * (H - PAD.t - PAD.b);
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", maxWidth: W, display: "block" }}>
      <line x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={H - PAD.b} stroke="var(--border-strong)" />
      <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="var(--border-strong)" />
      {[y0 + (y1 - y0) * 0.06, (y0 + y1) / 2, y1 - (y1 - y0) * 0.06].map((v, i) => (
        <text key={i} x={PAD.l - 4} y={sy(v) + 3} textAnchor="end" fontSize={9} fill="var(--text-faint)">{tick(v)}</text>
      ))}
      {children}
    </svg>
  );
}

const PHASE_FILL: Record<string, string> = { before: "var(--text-faint)", I: "var(--accent)", II: "var(--warn)" };

export default function ControlPanel({ panel, names, phases }: { panel: SpcPanel; names?: string[]; phases?: string[] | null }) {
  const at = (i: number): string => (names?.[i] ? `${i + 1} (${names[i]})` : String(i + 1));
  const n = panel.values.length;
  const [y0, y1] = extent([...panel.values, ...panel.ucl, ...panel.lcl, panel.center, ...(panel.center_line ?? [])]);
  const sx = (i: number) => PAD.l + (n <= 1 ? 0.5 : i / (n - 1)) * (W - PAD.l - PAD.r);
  const sy = (v: number) => PAD.t + (1 - (v - y0) / (y1 - y0)) * (H - PAD.t - PAD.b);
  const flagged = new Set([...panel.beyond_limits, ...panel.flagged]);
  const spans = phaseSpans(phases);
  const half = n <= 1 ? 0 : (W - PAD.l - PAD.r) / (n - 1) / 2;
  return (
    <figure style={{ margin: "0 0 8px" }}>
      <figcaption className="qzk-field-lbl">
        {panel.name} chart · center {panel.center_line ? limitRange(panel.center_line, tick) : tick(panel.center)} · UCL {limitRange(panel.ucl, tick)} · LCL {limitRange(panel.lcl, tick)}
        {flagged.size > 0 && <span style={{ color: "var(--danger)" }}> · {flagged.size} signal{flagged.size > 1 ? "s" : ""}</span>}
      </figcaption>
      <Frame y0={y0} y1={y1} label={`${panel.name} control chart`}>
        {spans.map((s) => (
          <rect key={`${s.phase}-${s.from}`} data-phase={s.phase} x={Math.max(PAD.l, sx(s.from) - half)} y={PAD.t}
            width={Math.max(0, Math.min(W - PAD.r, sx(s.to) + half) - Math.max(PAD.l, sx(s.from) - half))} height={H - PAD.t - PAD.b}
            fill={PHASE_FILL[s.phase] ?? "var(--text-faint)"} opacity={0.12} />
        ))}
        {spans.slice(1).map((s) => (
          <line key={`b${s.from}`} data-phase-boundary="" x1={sx(s.from) - half} x2={sx(s.from) - half} y1={PAD.t} y2={H - PAD.b}
            stroke="var(--text-dim)" strokeDasharray="2 3" />
        ))}
        <path data-limit="ucl" d={stepPath(panel.ucl, sx, sy)} fill="none" stroke="var(--danger)" strokeDasharray="4 3" />
        <path data-limit="lcl" d={stepPath(panel.lcl, sx, sy)} fill="none" stroke="var(--danger)" strokeDasharray="4 3" />
        {panel.center_line
          ? <path data-limit="center" d={stepPath(panel.center_line, sx, sy)} fill="none" stroke="var(--text-dim)" />
          : <line x1={PAD.l} x2={W - PAD.r} y1={sy(panel.center)} y2={sy(panel.center)} stroke="var(--text-dim)" />}
        <path d={brokenPath(panel.values, sx, sy)} fill="none" stroke="var(--accent)" strokeWidth={1.2} />
        {panel.values.map((v, i) => fin(v) && (
          <circle key={i} cx={sx(i)} cy={sy(v)} r={flagged.has(i) ? 3.8 : 2.4} data-flagged={flagged.has(i) || undefined}
            fill={flagged.has(i) ? "var(--danger)" : "var(--accent)"} />
        ))}
        <text x={PAD.l} y={H - 6} fontSize={9} fill="var(--text-faint)">{names?.[0] ?? 1}</text>
        <text x={W - PAD.r} y={H - 6} fontSize={9} textAnchor="end" fill="var(--text-faint)">{names?.[n - 1] ?? n}</text>
      </Frame>
      {panel.violations.filter((v) => v.indices.length > 0).map((v) => (
        <div key={v.rule} className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>
          {v.label}: point{v.indices.length > 1 ? "s" : ""} {v.indices.slice(0, 12).map(at).join(", ")}{v.indices.length > 12 ? ", …" : ""}
        </div>
      ))}
    </figure>
  );
}
