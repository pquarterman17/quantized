// The plain-language reason a column was left off the first plot as a "monitor"
// (lib/firstPlot.ts decides; this only says why, with the column's real range, for
// the "How this was plotted" popover). Mirrors firstPlot's monitor tests in the same
// order, so the sentence names the rule that actually fired.
import { DATA_NAME, isTemp, MONITOR } from "./firstPlot";
import type { DataStruct } from "./types";

const num = (v: number, digits = 4): string => String(Number(v.toPrecision(digits)));
/** "lo–hi" at the fewest significant digits (4 up to 9) that still tell the two ends apart. */
function span(lo: number, hi: number): string {
  for (let d = 4; d < 9; d++) if (num(lo, d) !== num(hi, d)) return `${num(lo, d)}–${num(hi, d)}`;
  return num(lo, 9);
}

/** The finite min and max of column `c` (strided like firstPlot's `flat`), or null when it has none. */
function range(ds: DataStruct, c: number): [number, number] | null {
  const step = Math.max(1, Math.floor(ds.values.length / 2000));
  let lo = Infinity;
  let hi = -Infinity;
  for (let r = 0; r < ds.values.length; r += step) {
    const v = ds.values[r][c];
    if (Number.isFinite(v)) [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
  }
  return hi >= lo ? [lo, hi] : null;
}

/** One sentence: why `c` was treated as a monitor against X column `xKey` (null = the row/time axis). */
export function monitorWhy(ds: DataStruct, c: number, xKey: number | null): string {
  const md = ds.metadata ?? {};
  const name = ds.labels[c];
  const unit = (ds.units[c] ?? "").trim();
  const xLabel = xKey == null ? String(md["x_column_long"] || md["x_column_name"] || "X") : ds.labels[xKey];
  const xUnit = (xKey == null ? String(md["x_column_unit"] ?? "") : (ds.units[xKey] ?? "")).trim();
  const r = range(ds, c);
  const at = r ? ` (${r[0] === r[1] ? num(r[0]) : span(r[0], r[1])}${unit ? ` ${unit}` : ""})` : "";
  const tail = "so it was treated as a monitor, not plotted.";
  if (r && r[1] - r[0] <= 1e-6 * Math.max(Math.abs(r[0]), Math.abs(r[1]))) return `${name} never changes${at}, ${tail}`;
  if (isTemp(name, unit) && !isTemp(xLabel, xUnit)) {
    const spread = r ? ((r[1] - r[0]) / Math.max(Math.abs(r[0]), Math.abs(r[1]))) * 100 : NaN;
    if (Number.isFinite(spread) && spread < 5) return `${name} varies by only ${spread < 0.05 ? "<0.1" : (Math.round(spread * 10) / 10).toString()} %${at}, ${tail}`;
    return `${name} is read alongside ${xLabel}, not the measured quantity${at}, ${tail}`;
  }
  if (MONITOR.test(name) && !DATA_NAME.test(name)) return `${name} looks like a status or setpoint column${at}, ${tail}`;
  if (unit !== "" && unit === xUnit) return `${name} is in the same unit as ${xLabel}${at}, so it was treated as a readback of X, not plotted.`;
  return `${name} was treated as a monitor${at}, not plotted.`;
}
