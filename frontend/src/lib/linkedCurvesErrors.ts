// Error bars of a LIVE graph (lib/linkedCurves.ts): each curve carries the symmetric Y error of ITS source curve.
//
// The pairing is read from the source by identity -- (source dataset, Y column) -> the source column that holds its
// error -- on every assembly, never stored as a graph column index, so it cannot go stale when curves are added,
// removed, reordered or re-bound, when a source gains or loses a column, or when the graph is saved and reopened.
//
// Layout: when ANY curve has an error, the graph's columns are the n curve columns followed by n error columns,
// error i at column n + i (NaN where curve i has none). A curve shift (Layer Contents) is therefore two column shifts
// (`withErrorShifts`), so every channel-indexed reference follows the error column through the same machinery.
//
// Fail closed: only a PROVEN pairing is carried -- a committed role (`Dataset.errorRoles`, reviewed at import or
// confirmed by the user), an Origin designation or a parser's `error_channels` hint, never a name guess. X and
// asymmetric errors are not carried (the graph's bars are the plain symmetric Y bars); `uncarriedErrors` names them.

import type { ColumnShift } from "./channelRemap";
import { defaultErrKeys } from "./errorbars";
import { errKeysFromBindings, type ErrorBinding } from "./errorRoles";
import type { Dataset, LinkedCurve } from "./types";

/** The source column holding the proven symmetric Y error of `ds`'s column `yKey`, or null. */
export function sourceYError(ds: Dataset, yKey: number): number | null {
  const pairs = { ...defaultErrKeys(ds.data, ds.columnDesignations), ...errKeysFromBindings(ds.errorRoles ?? []) };
  const col = pairs[yKey];
  const width = ds.data.labels.length;
  return col !== undefined && Number.isInteger(col) && col >= 0 && col < width && col !== yKey ? col : null;
}

/** Whether `ds`'s column `yKey` has an error that a graph does NOT carry (X or asymmetric). */
export function hasUncarriedError(ds: Dataset, yKey: number): boolean {
  return (ds.errorRoles ?? []).some((b) => b.target === yKey && (b.axis === "x" || b.side !== "both"));
}

/** Per curve, the source column of its error (null: none, or the curve is not drawable). */
export function curveErrorCols(curves: readonly LinkedCurve[], byId: ReadonlyMap<string, Dataset>): (number | null)[] {
  return curves.map((c) => {
    const ds = byId.get(c.datasetId);
    const width = ds?.data.labels.length ?? 0;
    if (!ds || c.yKey < 0 || c.yKey >= width || (c.xKey !== null && (c.xKey < 0 || c.xKey >= width))) return null;
    return sourceYError(ds, c.yKey);
  });
}

/** The graph's bindings of its error block: error column n + i bars curve i. */
export function linkedErrorBindings(curves: readonly LinkedCurve[], byId: ReadonlyMap<string, Dataset>): ErrorBinding[] {
  const n = curves.length;
  return curveErrorCols(curves, byId).flatMap((e, i) => (e === null ? [] : [{ channel: n + i, target: i, axis: "y" as const, side: "both" as const }]));
}

/** `roles` with the graph's own error block replaced by `derived` (roles on curve columns are the user's and stay). */
export function mergeLinkedErrorRoles(roles: readonly ErrorBinding[] | undefined, n: number, derived: readonly ErrorBinding[]): ErrorBinding[] | undefined {
  const kept = (roles ?? []).filter((b) => b.channel < n && b.target < n);
  if (derived.length === 0) return roles && kept.length === roles.length ? (roles as ErrorBinding[]) : kept.length ? kept : undefined;
  return [...kept, ...derived];
}

/** The column shifts a curve shift is on a graph with an error block: the curve's own column, then its error column.
 *  `n` is the curve count BEFORE the shift. */
export function withErrorShifts(shift: ColumnShift, n: number): ColumnShift[] {
  if (typeof shift === "number") return [shift, n - 1 + shift];
  if ("inserted" in shift) return [shift, { inserted: n + 1 + shift.inserted }];
  return [shift, { from: n + shift.from, to: n + shift.to }];
}

/** The curve count after `shift`. */
export function curveCountAfter(n: number, shift: ColumnShift): number {
  return typeof shift === "number" ? n - 1 : "inserted" in shift ? n + 1 : n;
}
