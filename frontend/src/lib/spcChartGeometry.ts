// Control-chart drawing helpers (gap audit 3.2): per-point limits are STEPPED lines (one level per
// subgroup, a staircase when the limit follows the subgroup size), never a slanted segment between
// points, and a baseline's phases are contiguous spans. Pure: no React.

import type { SpcNum } from "./api/statsTestsSpc";

const fin = (v: SpcNum | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** SVG path of a stepped line: each finite point owns the span from the midpoint before it to the midpoint after it. */
export function stepPath(ys: readonly SpcNum[], sx: (i: number) => number, sy: (v: number) => number): string {
  const n = ys.length;
  let d = "";
  let prevFinite = false;
  for (let i = 0; i < n; i++) {
    const y = ys[i];
    if (!fin(y)) { prevFinite = false; continue; }
    const left = i === 0 ? sx(0) : (sx(i - 1) + sx(i)) / 2;
    const right = i === n - 1 ? sx(n - 1) : (sx(i) + sx(i + 1)) / 2;
    d += prevFinite ? `V${sy(y).toFixed(1)}` : `${d ? " " : ""}M${left.toFixed(1)},${sy(y).toFixed(1)}`;
    d += `H${right.toFixed(1)}`;
    prevFinite = true;
  }
  return d;
}

/** Straight polyline through the finite points, broken at a missing one. */
export function brokenPath(ys: readonly SpcNum[], sx: (i: number) => number, sy: (v: number) => number): string {
  let d = "";
  let pen = false;
  ys.forEach((y, i) => {
    if (!fin(y)) { pen = false; return; }
    d += `${pen ? "L" : d ? " M" : "M"}${sx(i).toFixed(1)},${sy(y).toFixed(1)}`;
    pen = true;
  });
  return d;
}

export interface PhaseSpan { phase: string; from: number; to: number }

/** Consecutive runs of the same phase label (inclusive point indices). */
export function phaseSpans(phases: readonly string[] | null | undefined): PhaseSpan[] {
  if (!phases || phases.length === 0) return [];
  const out: PhaseSpan[] = [];
  phases.forEach((p, i) => {
    const last = out[out.length - 1];
    if (last && last.phase === p) last.to = i;
    else out.push({ phase: p, from: i, to: i });
  });
  return out;
}

/** The legend wording the on-screen chart and the exported figure share (calc/figure_spc.py `phase_legend_labels`). */
export function phaseLabel(phase: string, limitsMode: string | undefined): string {
  if (phase === "I") return "Phase I (limits computed)";
  if (phase === "II") return limitsMode === "frozen" ? "Phase II (frozen limits applied)" : "Phase II (baseline limits applied)";
  if (phase === "before") return "Before baseline (limits applied)";
  return phase;
}

/** "lo" or "lo to hi" for the finite values of a limit array (the caption of a stepped limit). */
export function limitRange(xs: readonly SpcNum[], fmt: (v: number) => string): string {
  const v = xs.filter(fin);
  if (v.length === 0) return "-";
  const lo = Math.min(...v), hi = Math.max(...v);
  return lo === hi ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}`;
}
