// The Transition tab's pure parts: what the inputs must be, how a result is written
// as text, the result table as a worksheet, and the marks drawn on the plot.

import type { OriginDesignation } from "../../../lib/columnmeta";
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

/** Two significant figures: a window, spacing or noise is known to about that, not to six. */
export const sig2 = (v: number): string => (Number.isFinite(v) ? Number(v.toPrecision(2)).toString().replace(/^(\d)$/, "$1.0") : "—");

/** Temperatures of a sweep's ends to the decimals its point spacing resolves (spacing 1.0 K: whole kelvin). */
export function endText(v: number, spacing: number): string {
  const dec = spacing > 0 ? Math.min(4, Math.max(0, Math.ceil(-Math.log10(spacing)))) : 2;
  return v.toFixed(dec);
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

const SHORT_METHOD: Record<string, string> = {
  steepest: "steepest slope", chi_peak: "peak of χ", fisher: "peak of d(χT)/dT", two_tangent: "onset", sc_step: "50 % midpoint",
};

/** The label drawn beside a mark: symbol, value with error, and the method (one sweep) or the sweep (several: the
 *  label must stay short enough to sit beside its line without meeting the next one). */
export function markLabel(row: TransitionRow, branch: string, several: boolean): string {
  const value = `${SYMBOL[row.method] ?? "T"} = ${tcText(row.t ?? NaN, row.err)}`;
  return several ? `${value}, ${branch}` : `${value} (${SHORT_METHOD[row.method] ?? row.label.toLowerCase()})`;
}

/** Marks for the headline row of each branch: a reference line and a faint band for the error. The label of the
 *  left-most line runs to its left and that of the right-most to its right, so two labels never overlap; a lone mark
 *  takes the side with more room. */
export function transitionMarks(res: TransitionResponse, datasetId: string): { lines: Omit<RefLine, "id">[]; shades: Omit<RegionShade, "id">[] } {
  const lines: Omit<RefLine, "id">[] = [];
  const shades: Omit<RegionShade, "id">[] = [];
  const colours = ["#1f77b4", "#d62728", "#2ca02c", "#9467bd"];
  const found = res.branches.flatMap((b, k) => {
    const row = b.results.find((r) => r.ok && r.t != null);
    return row && row.t != null ? [{ b, k, row, t: row.t }] : [];
  });
  // No label place of its own: the shared reference-line placement keeps the labels off the curves,
  // off each other and off the ticks (calc/figure_refline_labels.label_rows and its screen twin).
  found.forEach(({ b, k, row, t }) => {
    const colour = colours[k % colours.length]!;
    lines.push({
      axis: "x", value: t, label: markLabel(row, b.label, res.branches.length > 1),
      groupId: `transition:${datasetId}`, groupLabel: `Transition temperature (${SHORT_METHOD[row.method] ?? row.label})`,
      look: { c: colour, w: 1.2, ds: "dashed" },
    });
    if (row.err != null && row.err > 0) {
      shades.push({ x1: t - row.err, x2: t + row.err, y1: 0, y2: 0, fill: colour, fullHeight: true, opacity: 0.18 });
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

/** Smoothed M and dM/dT of every branch, to plot under the transition. Each branch has its own temperature grid,
 *  so a second and later branch brings its own X column (`columnDesignations`); short branches end in gaps. */
export function transitionCurves(
  res: TransitionResponse, yLabel: string, yUnit: string,
): { data: DataStruct; columnDesignations: Record<number, OriginDesignation> } | null {
  const first = res.branches[0];
  if (!first) return null;
  const many = res.branches.length > 1;
  const rows = Math.max(...res.branches.map((b) => b.curve.t.length));
  const pad = (v: readonly number[]): number[] => Array.from({ length: rows }, (_, i) => v[i] ?? Number.NaN);
  const labels: string[] = [];
  const units: string[] = [];
  const cols: number[][] = [];
  const columnDesignations: Record<number, OriginDesignation> = {};
  res.branches.forEach((b, i) => {
    const tag = many ? ` [${b.label}]` : "";
    if (i > 0) {
      columnDesignations[cols.length] = "X";
      labels.push(`Temperature${tag}`); units.push("K"); cols.push(pad(b.curve.t));
    }
    columnDesignations[cols.length] = "Y";
    columnDesignations[cols.length + 1] = "Y";
    labels.push(`${yLabel} (smoothed)${tag}`, `d${yLabel}/dT${tag}`);
    units.push(yUnit, yUnit ? `${yUnit}/K` : "1/K");
    cols.push(pad(b.curve.m), pad(b.curve.dmdt));
  });
  return {
    data: {
      time: pad(first.curve.t), values: Array.from({ length: rows }, (_, r) => cols.map((c) => c[r]!)), labels, units,
      metadata: {
        source: "mag-transition-curve", x_column_name: "Temperature", x_column_unit: "K",
        branch: res.branches.map((b) => b.label).join(", "), window_k: first.window_k,
      },
    },
    columnDesignations,
  };
}
