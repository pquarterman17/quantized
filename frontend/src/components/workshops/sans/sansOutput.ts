// Small-angle scattering window: the worksheet "→ Library" writes, and how its figure looks (pure).
//
// The sheet is the figure's data, in the shape a figure needs:
//   * the plotted quantity with its error in the next column, bound as Y error bars;
//   * a fitted line that has values ONLY inside the fitted range (NaN elsewhere), so it is drawn as a
//     line over the range and nowhere else; for Guinier a second, separate column carries the short
//     extension of the line down to Q = 0;
//   * the points outside the fitted range stay (in the plotted column), as far as the Guinier region
//     reaches (2.2 times the last fitted Q), so the region the line belongs to is what one sees.
// Names and units are on the columns and on the X (metadata x_column_name / x_column_unit).

import type { DataStruct } from "../../../lib/types";
import type { ErrorBinding } from "../../../lib/errorRoles";
import type { SeriesStyle } from "../../../lib/seriesStyleTypes";
import { guinierYLabel, guinierYOf } from "./sansPlots";
import { qLabel, type QUnit } from "./sansInput";
import type { SansRun } from "./useSans";

/** What the figure over a sheet shows: which columns, how they are drawn, the axes. */
export interface SansFigureLook {
  yKeys: number[];
  styles: Record<number, Partial<SeriesStyle>>;
  seriesLabels: Record<number, string>;
  xLabel: string;
  yLabel: string;
  xScale: "linear" | "log";
  yScale: "linear" | "log";
  xLim: [number | null, number | null] | null;
  yLim?: [number | null, number | null] | null;
  /** The corner of the plot the fewest points reach, for the legend. */
  legendPos?: "ne" | "nw" | "se" | "sw";
  title: string;
}

export interface SansSheet {
  name: string;
  data: DataStruct;
  errorRoles: ErrorBinding[];
  look: SansFigureLook;
  /** Q values of points left off the figure's axis (still in the sheet). */
  detached?: number[];
}

const POINTS: Partial<SeriesStyle> = { marker: true, width: 0 };
const LINE: Partial<SeriesStyle> = { marker: false, width: 3 }; // drawn over dense markers: thick enough to read
const DASHED: Partial<SeriesStyle> = { marker: false, width: 1.5, line: "dashed" };
const NAN = Number.NaN;

/** The Q span a log figure shows. A point far below the rest (over a decade under its neighbour: a beam-centre
 *  bin, a Q near zero) stays in the sheet but is left off the axis, which would otherwise spend most of its length
 *  on it; `detached` lists those Q values so the window can say so. */
export function figureSpan(qs: readonly number[]): { lo: number; hi: number; detached: number[] } | null {
  const s = [...qs].filter((v) => v > 0).sort((a, b) => a - b);
  if (s.length === 0) return null;
  let from = 0;
  while (from < s.length - 3 && s[from + 1]! / s[from]! > 10) from++;
  return { lo: s[from]!, hi: s[s.length - 1]!, detached: s.slice(0, from) };
}

/** The corner box (40 % of the width, 30 % of the height) holding the fewest points of a log-log plot. */
export function emptiestCorner(q: readonly number[], i: readonly number[], rows: readonly number[]): "ne" | "nw" | "se" | "sw" {
  const x = rows.map((k) => Math.log10(q[k]!));
  const y = rows.map((k) => Math.log10(i[k]!));
  const [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
  const fx = (v: number): number => (x1 > x0 ? (v - x0) / (x1 - x0) : 0.5);
  const fy = (v: number): number => (y1 > y0 ? (v - y0) / (y1 - y0) : 0.5);
  const count = (right: boolean, top: boolean): number => x.filter((v, n) => (right ? fx(v) > 0.6 : fx(v) < 0.4) && (top ? fy(y[n]!) > 0.7 : fy(y[n]!) < 0.3)).length;
  const order: ["ne" | "nw" | "se" | "sw", number][] = [["sw", count(false, false)], ["ne", count(true, true)], ["se", count(true, false)], ["nw", count(false, true)]];
  return order.reduce((best, c) => (c[1] < best[1] ? c : best))[0];
}

/** The log-log figure's axes from the points it shows: Q from the span, I from those points (a little room each side). */
function logLooks(q: readonly number[], i: readonly number[], rows: readonly number[]): Pick<SansFigureLook, "xLim" | "yLim" | "legendPos"> & { detached: number[] } {
  const span = figureSpan(rows.map((k) => q[k]!));
  if (!span) return { xLim: null, yLim: null, detached: [] };
  const shown = rows.filter((k) => q[k]! >= span.lo);
  const ys = shown.map((k) => i[k]!);
  return { xLim: [span.lo / 1.25, span.hi * 1.25], yLim: [Math.min(...ys) / 1.5, Math.max(...ys) * 1.5], legendPos: emptiestCorner(q, i, shown), detached: span.detached };
}

/** Said beside a log figure that leaves points off its Q axis ([] when it leaves none). */
export function detachedNote(q: readonly number[], i: readonly number[]): string[] {
  const span = figureSpan(q.filter((v, k) => v > 0 && i[k]! > 0));
  if (!span || span.detached.length === 0) return [];
  const n = span.detached.length;
  return [`${n} point${n === 1 ? "" : "s"} below Q = ${span.lo.toExponential(1)} (at ${span.detached.map((v) => v.toExponential(1)).join(", ")}) lie far from the rest and are left off the figure's Q axis. They are still in the worksheet.`];
}

const sq = (u: QUnit): string => qLabel(u).replace("¹", "²");
const withUnit = (name: string, unit: string): string => (unit ? `${name} (${unit})` : name);

export function sansSheet(run: SansRun, sourceName: string, unit: QUnit, iUnit: string): SansSheet {
  const { q, i, di } = run.data;
  const valid = q.map((_, k) => k).filter((k) => q[k]! > 0 && i[k]! > 0).sort((a, b) => q[a]! - q[b]!);
  const roles = (n: number): ErrorBinding[] => (di ? [{ channel: n, target: 0, axis: "y", side: "both" }] : []);

  if (run.mode === "guinier") {
    const r = run.res;
    const used = new Set(r.used_indices);
    const reach = 2.2 * r.q_last;
    const rows = valid.filter((k) => q[k]! <= reach || used.has(k));
    const yl = guinierYLabel(r.form);
    const line = (x: number): number => r.intercept + r.slope * x;
    const first = r.q_first * r.q_first;
    // Q² = 0: no data there, only the extension of the line.
    const cells: number[][] = [[NAN, ...(di ? [NAN] : []), NAN, line(0)]];
    const xs: number[] = [0];
    for (const k of rows) {
      const x = q[k]! * q[k]!;
      xs.push(x);
      cells.push([
        guinierYOf(r.form, q[k]!, i[k]!),
        ...(di ? [di[k]! / i[k]!] : []),
        used.has(k) ? line(x) : NAN,
        x <= first * (1 + 1e-12) ? line(x) : NAN,
      ]);
    }
    const lineAt = di ? 2 : 1;
    const nUsed = rows.filter((k) => used.has(k)).length;
    return {
      name: `${sourceName} (Guinier ${r.form})`,
      errorRoles: roles(1),
      data: {
        time: xs,
        values: cells,
        labels: [yl, ...(di ? [`${yl} error`] : []), `${yl} Guinier line`, `${yl} extrapolated to Q = 0`],
        units: ["", ...(di ? [""] : []), "", ""],
        metadata: {
          x_column_name: "Q²", x_column_unit: sq(unit),
          guinier: {
            form: r.form, size_name: r.size_name, size: r.size, size_err: r.size_err, i0: r.i0, i0_err: r.i0_err,
            q_first: r.q_first, q_last: r.q_last, qsize_max: r.qsize_max, n_points: r.n_points, points_in_sheet: rows.length, points_in_range: nUsed,
          },
        },
      },
      look: {
        yKeys: [0, lineAt, lineAt + 1],
        styles: { 0: POINTS, [lineAt]: LINE, [lineAt + 1]: DASHED },
        seriesLabels: { 0: "data", [lineAt]: "Guinier line", [lineAt + 1]: "extrapolation to Q = 0" },
        xLabel: withUnit("Q²", sq(unit)), yLabel: yl, xScale: "linear", yScale: "linear",
        xLim: [0, Math.max(...xs) * 1.04], title: "",
      },
    };
  }

  if (run.mode === "power") {
    const r = run.res;
    // The route's curve (smeared when the fit was), never P·Q^-n + B rebuilt here: that is the unsmeared law.
    const used = new Map(r.used_indices.map((idx, k) => [idx, k] as const));
    const smeared = r.smearing === "pinhole" || r.smearing === "slit";
    const lineAt = di ? 2 : 1;
    const axes = logLooks(q, i, valid);
    return {
      name: `${sourceName} (power law)`,
      detached: axes.detached,
      errorRoles: roles(1),
      data: {
        time: valid.map((k) => q[k]!),
        values: valid.map((k) => [i[k]!, ...(di ? [di[k]!] : []), used.has(k) && r.describes_data !== false ? r.curve[used.get(k)!]! : NAN]),
        labels: ["I", ...(di ? ["I error"] : []), smeared ? "P·Q^-n + B, smeared" : "P·Q^-n + B"],
        units: [iUnit, ...(di ? [iUnit] : []), iUnit],
        metadata: {
          x_column_name: "Q", x_column_unit: qLabel(unit),
          power_law: { exponent: r.exponent, exponent_err: r.exponent_err, constant: r.constant, background: r.background, q_first: r.q_first, q_last: r.q_last },
        },
      },
      look: {
        yKeys: r.describes_data === false ? [0] : [0, lineAt], styles: { 0: POINTS, [lineAt]: LINE }, seriesLabels: { 0: "data", [lineAt]: smeared ? "smeared power-law fit" : "power-law fit" }, // no curve: no legend entry for it
        xLabel: withUnit("Q", qLabel(unit)), yLabel: withUnit("I", iUnit), xScale: "log", yScale: "log", xLim: axes.xLim, yLim: axes.yLim, legendPos: axes.legendPos, title: "",
      },
    };
  }

  if (run.mode === "model") {
    const r = run.res;
    const used = new Map(r.used_indices.map((idx, k) => [idx, k] as const));
    const lineAt = di ? 2 : 1;
    const fitted = r.param_names.map((n, k) => `${n}=${r.params[k]}`);
    const axes = logLooks(q, i, valid);
    return {
      name: `${sourceName} (${r.model})`,
      detached: axes.detached,
      errorRoles: roles(1),
      data: {
        time: valid.map((k) => q[k]!),
        values: valid.map((k) => [i[k]!, ...(di ? [di[k]!] : []), used.has(k) && r.describes_data !== false ? r.curve[used.get(k)!]! : NAN]),
        labels: ["I", ...(di ? ["I error"] : []), r.smearing === "none" ? "model" : "model, smeared"],
        units: [iUnit, ...(di ? [iUnit] : []), iUnit],
        metadata: { x_column_name: "Q", x_column_unit: qLabel(unit), sans_model: { model: r.model, smearing: r.smearing, fitted } },
      },
      look: {
        yKeys: r.describes_data === false ? [0] : [0, lineAt], styles: { 0: POINTS, [lineAt]: LINE }, seriesLabels: { 0: "data", [lineAt]: r.smearing === "none" ? "fit" : "smeared fit" },
        xLabel: withUnit("Q", qLabel(unit)), yLabel: withUnit("I", iUnit), xScale: "log", yScale: "log", xLim: axes.xLim, yLim: axes.yLim, legendPos: axes.legendPos, title: "",
      },
    };
  }

  const r = run.res;
  const withErr = r.y_err !== null && r.y_err !== undefined;
  const xName = r.x_label.replace(/ \(.*\)$/, "");
  // A unit is the parenthesis AFTER A SPACE: "I/I(0)" ends in one that is part of the name.
  const xUnit = (/ \((.*)\)$/.exec(r.x_label)?.[1]) ?? "";
  const yName = r.y_label.replace(/ \(.*\)$/, "");
  const yUnit = (/ \((.*)\)$/.exec(r.y_label)?.[1]) ?? "";
  return {
    name: `${sourceName} (${r.name})`,
    errorRoles: withErr ? [{ channel: 1, target: 0, axis: "y", side: "both" }] : [],
    data: {
      time: r.x,
      values: r.y.map((y, k) => (withErr ? [y, r.y_err![k]!] : [y])),
      labels: withErr ? [yName, `${yName} error`] : [yName],
      units: withErr ? [yUnit, yUnit] : [yUnit],
      metadata: { x_column_name: xName, x_column_unit: xUnit },
    },
    look: {
      yKeys: [0], styles: { 0: POINTS }, seriesLabels: { 0: r.name }, xLabel: r.x_label, yLabel: r.y_label,
      xScale: "linear", yScale: "linear", xLim: null, title: "",
    },
  };
}
