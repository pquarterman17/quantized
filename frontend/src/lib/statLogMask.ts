// What a log value axis means for the violin, histogram, CDF and Q-Q plots (the twin of `calc/statplots_log.py`).
//
// A value at or below zero has no place on a log axis. It is LEFT OUT before anything is estimated (a cell of the picked
// value columns becomes NaN, which every statistics path already skips), and the plot's footnote counts them: nothing
// is dropped silently. What is estimated from the rest happens in log space on the server (the violin density, the
// histogram bins, the log-normal Q-Q line); the screen and the export both ask for it from the same axis setting.

import type { StatAxisView } from "./statAxisView";
import type { StatMode } from "./statstage";
import type { DataStruct } from "./types";

/** The plot kinds that take a log value axis here, and the screen axis that is their value axis (a Q-Q plot's sample is
 *  on Y unless it is turned: `orientation: "data"`). */
const VALUE_AXIS: Partial<Record<StatMode, "x" | "y">> = { violin: "y", histogram: "x", cdf: "x", qq: "y" };

const WHAT: Partial<Record<StatMode, string>> = { violin: "density estimate", histogram: "bins", cdf: "curve", qq: "quantiles" };

/** The value axis of `mode`'s plot, or null when the plot is not one of these kinds. */
export function logKindAxis(mode: StatMode, qqData = false): "x" | "y" | null {
  if (mode === "qq" && qqData) return "x";
  return VALUE_AXIS[mode] ?? null;
}

/** True when the page set a log, ln or log2 scale on this plot's value axis. */
export function isLogValueAxis(mode: StatMode, axes: StatAxisView | null | undefined, qqData = false): boolean {
  const which = logKindAxis(mode, qqData);
  return !!which && !!axes && axes[which].scale !== "linear";
}

/** The footnote for `n` values a log axis leaves out of `mode`'s plot (null for none); the wire fixture
 *  `stat_log_values.json` pins the sentence against `calc.statplots_log.dropped_note`. */
export function logDroppedNote(mode: StatMode, n: number): string | null {
  if (!(n > 0)) return null;
  return `Log axis: ${n} ${n === 1 ? "value is" : "values are"} at or below zero and not drawn (left out of the ${WHAT[mode] ?? "plot"}).`;
}

/** `data` with every finite cell at or below zero of the columns `cols` (-1: the X column) made NaN, and how many there were.
 *  The data is returned as it is when nothing changes. */
export function maskNonPositive(data: DataStruct, cols: readonly number[]): { data: DataStruct; dropped: number } {
  const want = [...new Set(cols)].filter((c) => c >= -1 && c < data.labels.length);
  let dropped = 0;
  let time = data.time;
  const values = data.values.map((row, r) => {
    let out = row;
    for (const c of want) {
      const v = c < 0 ? data.time[r] : row[c];
      if (!(Number.isFinite(v) && v <= 0)) continue;
      dropped += 1;
      if (c < 0) {
        if (time === data.time) time = [...data.time];
        time[r] = NaN;
      } else {
        if (out === row) out = [...row];
        out[c] = NaN;
      }
    }
    return out;
  });
  return dropped === 0 ? { data, dropped: 0 } : { data: { ...data, time, values }, dropped };
}

/** The columns a plot of `mode` reads its values from: the picked value column, the plotted channels (a violin of
 *  channels) and the extra histogram / CDF columns. */
export function valueColumns(mode: StatMode, valueCol: number, plotted: readonly number[], histCols: readonly number[]): number[] {
  if (mode === "qq") return [valueCol];
  if (mode === "violin") return [valueCol, ...plotted];
  return [valueCol, ...histCols];
}
