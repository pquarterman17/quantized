// Small-angle scattering window: the figures (pure). Each builder returns a PlotPayload
// whose x column is ascending and carries every point of every series, with null where a
// series has no value (the Tauc plot's pattern), so a fitted line can run past the data.

import type { PlotPayload } from "../../../lib/plotdata";
import type { GuinierResult, PowerLawResult, SansTransformResult } from "../../../lib/api/sans";
import { qLabel, type QUnit } from "./sansInput";

type Row = [number, ...(number | null)[]];

function build(rows: Row[], series: PlotPayload["series"], xLabel: string, xUnit: string): PlotPayload {
  rows.sort((a, b) => a[0] - b[0]);
  const n = series.length;
  const data = [rows.map((r) => r[0])] as unknown as PlotPayload["data"] & (number | null)[][];
  for (let k = 1; k <= n; k++) (data as (number | null)[][]).push(rows.map((r) => r[k] ?? null));
  return { data, series, xLabel, xUnit };
}

/** What the Guinier form plots on y: ln I, ln(Q I) or ln(Q² I). */
export function guinierYLabel(form: string): string {
  return form === "rod" ? "ln(Q·I)" : form === "disc" ? "ln(Q²·I)" : "ln I";
}

export function guinierYOf(form: string, q: number, i: number): number {
  return Math.log(form === "rod" ? q * i : form === "disc" ? q * q * i : i);
}

/** ln I against Q²: points outside the fitted range muted, the range in full, the line from Q² = 0. */
export function guinierPayload(r: GuinierResult, q: readonly number[], i: readonly number[], unit: QUnit): PlotPayload {
  const used = new Set(r.used_indices);
  const rows: Row[] = [];
  q.forEach((qv, k) => {
    if (!(qv > 0 && i[k]! > 0)) return;
    const y = guinierYOf(r.form, qv, i[k]!);
    rows.push(used.has(k) ? [qv * qv, null, y, null] : [qv * qv, y, null, null]);
  });
  const xMax = Math.max(...r.x);
  rows.push([0, null, null, r.intercept]);
  rows.push([xMax, null, null, r.intercept + r.slope * xMax]);
  return build(rows, [
    { label: "other points", unit: "", kind: "points", muted: true },
    { label: "range fitted", unit: "", kind: "points" },
    { label: "Guinier line", unit: "", overlay: true, fit: true },
  ], `Q² (${qLabel(unit)}²)`, "");
}

/** Residuals of the Guinier line in units of their error, against Q². */
export function guinierResidualPayload(r: GuinierResult, unit: QUnit): PlotPayload {
  const rows: Row[] = r.x.map((x, k) => [x, r.residuals[k]!]);
  return build(rows, [{ label: r.weighted ? "residual / error" : "residual (ln)", unit: "", kind: "points" }], `Q² (${qLabel(unit)}²)`, "");
}

/** log10 I against log10 Q with the fitted power law over its range. */
export function powerLawPayload(r: PowerLawResult, q: readonly number[], i: readonly number[], unit: QUnit): PlotPayload {
  const used = new Map(r.used_indices.map((idx, k) => [idx, k] as const));
  const rows: Row[] = [];
  q.forEach((qv, k) => {
    if (!(qv > 0 && i[k]! > 0)) return;
    const lq = Math.log10(qv);
    const at = used.get(k);
    rows.push(at === undefined
      ? [lq, Math.log10(i[k]!), null, null]
      : [lq, null, Math.log10(i[k]!), r.curve[at]! > 0 ? Math.log10(r.curve[at]!) : null]);
  });
  return build(rows, [
    { label: "other points", unit: "", kind: "points", muted: true },
    { label: "range fitted", unit: "", kind: "points" },
    { label: "P·Q^-n + B", unit: "", overlay: true, fit: true },
  ], `log10 Q (${qLabel(unit)})`, "");
}

/** A derived sheet (Kratky, Porod, Zimm, Guinier) as points. */
export function derivedPayload(r: SansTransformResult): PlotPayload {
  const rows: Row[] = r.x.map((x, k) => [x, r.y[k]!]);
  return build(rows, [{ label: r.y_label, unit: "", kind: "points" }], r.x_label, "");
}
