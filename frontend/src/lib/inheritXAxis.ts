// A derived sheet (Dataset math, Average, a Signal operation, Resample) is computed ALONG its source's X, but the
// backend builds its metadata afresh, so the sheet lost what describes that X: its name, unit, whether it is drawn
// high-to-low (an IR wavenumber axis, `x_reversed`) and the technique. The plot then titled it "x" and drew an
// infrared curve left to right. `inheritXAxis` copies those from the sources onto the result, and only onto a result
// that does not name an X of its own and whose X values lie inside its sources' (a transform of another kind, a
// frequency axis, a row index, names its X or leaves that range).

import type { DataStruct } from "./types";

const X_NAME_KEYS = ["x_column_name", "x_column_long", "x_column_unit", "xLabel", "xUnit"] as const;

function finiteRange(x: readonly number[]): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of x) if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return lo <= hi ? [lo, hi] : null;
}

/** `out` with the X description of `sources` (the first is the primary one), where `out` names none of its own. */
export function inheritXAxis(out: DataStruct, sources: readonly DataStruct[]): DataStruct {
  const m = out.metadata ?? {};
  const first = sources[0]?.metadata ?? {};
  if (m.x_column_name || m.x_column_long || !(first.x_column_name || first.x_column_long)) return out;
  const own = finiteRange(out.time);
  const all = sources.flatMap((s) => s.time);
  const there = finiteRange(all);
  if (own && there) {
    const slack = 0.01 * (there[1] - there[0]);
    if (own[0] < there[0] - slack || own[1] > there[1] + slack) return out;
  }
  const add: Record<string, unknown> = {};
  for (const k of X_NAME_KEYS) if (m[k] === undefined && first[k] !== undefined) add[k] = first[k];
  // Reversed only when every source is: the one X axis of a result cannot run both ways.
  if (m.x_reversed === undefined && sources.length > 0 && sources.every((s) => s.metadata?.x_reversed === true)) add.x_reversed = true;
  if (m.technique === undefined && first.technique !== undefined) add.technique = first.technique;
  return Object.keys(add).length === 0 ? out : { ...out, metadata: { ...m, ...add } };
}
