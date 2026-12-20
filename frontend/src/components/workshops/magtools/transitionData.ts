// The Transition tab's pure parts: what the inputs must be, how a result is written
// as text, the result table as a worksheet, and the marks drawn on the plot.

import { detectMagXKind, magXAxis } from "../../../lib/magDataKind";
import { ownXKey } from "../../../lib/perSeriesX";
import type { TransitionBranch, TransitionResponse, TransitionRow } from "../../../lib/api/magneticTransition";
import type { DataStruct, Dataset, RefLine, RegionShade } from "../../../lib/types";

export const TRANSITION_PRODUCER = { id: "mag-transition", label: "Transition temperature", version: 1 } as const;

export const SYMBOL: Record<string, string> = {
  steepest: "Tc", chi_peak: "TN", fisher: "TN", two_tangent: "Tonset", sc_step: "Tc",
};

/** Why this worksheet cannot be analysed, or null. The X axis must be a declared temperature in kelvin. */
export function transitionProblem(dataset: Dataset | null, xKey: number | null, yKey: number): string | null {
  if (!dataset) return "Select a dataset first.";
  const axis = magXAxis(dataset.data, ownXKey(dataset, xKey, yKey));
  const detected = detectMagXKind(axis.label, axis.unit);
  if (detected.kind !== "temperature") return `The plotted x axis is not a declared temperature (${detected.reason}).`;
  if (!["k", "kelvin"].includes(axis.unit.trim().toLowerCase())) {
    return `The transition is read in kelvin; convert ${axis.unit || "the x axis"} to K first.`;
  }
  return null;
}

const sig = (v: number): string => {
  const a = Math.abs(v);
  return a >= 100 ? v.toFixed(1) : a >= 10 ? v.toFixed(2) : v.toFixed(3);
};

/** "119.7 ± 2.3 K": the error is rounded to what it can resolve, never shown as a bare number. */
export function tcText(t: number, err: number | null | undefined): string {
  if (err == null || !Number.isFinite(err)) return `${sig(t)} K`;
  const dec = err >= 10 ? 0 : err >= 1 ? 1 : err >= 0.1 ? 2 : 3;
  return `${t.toFixed(dec)} ± ${err.toFixed(dec)} K`;
}

export function rowSentence(row: TransitionRow): string {
  if (!row.ok || row.t == null) return `${row.label}: no value. ${row.reason}`;
  const extra = row.width != null ? ` Onset ${tcText(row.onset ?? NaN, row.onset_err)}, 10–90 % width ${tcText(row.width, row.width_err)}.` : "";
  return `${row.label}: ${SYMBOL[row.method] ?? "T"} = ${tcText(row.t, row.err)}.${extra}`;
}

/** The label drawn beside a mark: symbol, value with error, method. */
export function markLabel(row: TransitionRow, branch: string, several: boolean): string {
  const base = `${SYMBOL[row.method] ?? "T"} = ${tcText(row.t ?? NaN, row.err)} (${row.label.replace(/ \(.*\)$/, "").toLowerCase()})`;
  return several ? `${base}, ${branch}` : base;
}

/** Marks for the headline row of each branch: a reference line and a faint band for the error. */
export function transitionMarks(res: TransitionResponse, datasetId: string): { lines: Omit<RefLine, "id">[]; shades: Omit<RegionShade, "id">[] } {
  const lines: Omit<RefLine, "id">[] = [];
  const shades: Omit<RegionShade, "id">[] = [];
  const colours = ["#1f77b4", "#d62728", "#2ca02c", "#9467bd"];
  res.branches.forEach((b, k) => {
    const row = b.results.find((r) => r.ok && r.t != null);
    if (!row || row.t == null) return;
    const colour = colours[k % colours.length]!;
    // the label runs along the side with room: left of a line in the right half of the data, right of it otherwise
    const leftSide = (row.t - b.t_min) / Math.max(b.t_max - b.t_min, 1e-9) > 0.55;
    lines.push({
      axis: "x", value: row.t, label: markLabel(row, b.label, res.branches.length > 1),
      groupId: `transition:${datasetId}`, groupLabel: "Transition temperature",
      look: { c: colour, w: 1.2, ds: "dashed", lp: "s", la: leftSide ? "b" : "a" },
    });
    if (row.err != null && row.err > 0) {
      shades.push({ x1: row.t - row.err, x2: row.t + row.err, y1: 0, y2: 0, fill: colour, fullHeight: true, opacity: 0.18 });
    }
  });
  return { lines, shades };
}

const NUM = ["T (K)", "T error (K)", "Onset (K)", "Onset error (K)", "Width 10–90 % (K)", "Width error (K)", "Range min (K)", "Range max (K)", "Window ± (K)", "Spacing (K)"];

/** The result as a worksheet: one row per branch and method, numbers as numbers, words as text columns. */
export function transitionTable(res: TransitionResponse, file: string): DataStruct {
  const rows: { b: TransitionBranch; r: TransitionRow }[] = res.branches.flatMap((b) => b.results.map((r) => ({ b, r })));
  const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : Number.NaN);
  return {
    time: rows.map((_, i) => i + 1),
    values: rows.map(({ b, r }) => [n(r.t), n(r.err), n(r.onset), n(r.onset_err), n(r.width), n(r.width_err), b.t_min, b.t_max, b.window_k, b.spacing_k]),
    labels: NUM, units: NUM.map(() => "K"),
    metadata: {
      source: "mag-transition", x_column_name: "Row",
      text_columns: {
        File: rows.map(() => file),
        Branch: rows.map(({ b }) => b.label),
        Method: rows.map(({ r }) => r.label),
        Notes: rows.map(({ r, b }) => [r.ok ? "" : r.reason, ...(r.notes ?? []), b.window_auto ? "" : "Smoothing window set by hand."].filter(Boolean).join(" ")),
      },
    },
  };
}

/** Smoothed M and dM/dT of every branch, to plot under the transition. */
export function transitionCurves(res: TransitionResponse, yLabel: string, yUnit: string): DataStruct | null {
  const b = res.branches[0];
  if (!b) return null;
  return {
    time: b.curve.t,
    values: b.curve.t.map((_, i) => [b.curve.m[i]!, b.curve.dmdt[i]!]),
    labels: [`${yLabel} (smoothed)`, `d${yLabel}/dT`], units: [yUnit, yUnit ? `${yUnit}/K` : "1/K"],
    metadata: { source: "mag-transition-curve", x_column_name: "Temperature", x_column_unit: "K", branch: b.label, window_k: b.window_k },
  };
}
