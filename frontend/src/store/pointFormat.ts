// "Format this point…" (wave 53, Origin's Symbol > Colour by point): one row's colour, shape and size. The look is kept with the row
// states that exist (`Dataset.rowStyle`, `lib/rowStyle.ts`): per SOURCE row, so it follows sorting, row delete and insert
// (`sliceRowStyle`), a masked row and the data filter (those hide the row, they never renumber it). The series is switched to "Use
// row states" in the same step, so the point is drawn at once. Loaded with the popup (lazy); not a slice of useApp.

import { rowSizeOk, usableRowStyle, type RowStyle } from "../lib/rowStyle";
import { MARKER_SHAPE_VALUES } from "../lib/seriesStyleCycle";
import { resolvePendingEdit } from "./pendingEdit";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";

/** One point's look; `null` = automatic (the series' own), absent = leave as it is. */
export interface PointLook {
  color?: string | null;
  marker?: string | null;
  size?: number | null;
}

/** The look a row has now (`undefined` fields = automatic). */
export function pointLookOf(rs: RowStyle | undefined, row: number): { color?: string; marker?: string; size?: number } {
  const size = rs?.size?.[row];
  return { color: rs?.color?.[row] || undefined, marker: rs?.marker?.[row] || undefined, size: size && rowSizeOk(size) ? Number(size) : undefined };
}

/** `rs` over `n` rows with `row` given `look`, arrays that hold nothing dropped; the legend stays. */
export function withPointLook(rs: RowStyle | undefined, n: number, row: number, look: PointLook): RowStyle | undefined {
  const dense = (a: string[] | undefined): string[] => (a?.length === n ? [...a] : Array<string>(n).fill(""));
  const next = (cur: string[] | undefined, v: string | null | undefined): string[] | undefined => {
    if (v === undefined) return cur;
    const a = dense(cur);
    a[row] = v ?? "";
    return a.some(Boolean) ? a : undefined;
  };
  const color = next(rs?.color, look.color === undefined ? undefined : look.color && /^#[0-9a-f]{6}$/i.test(look.color) ? look.color.toLowerCase() : null);
  const marker = next(rs?.marker, look.marker === undefined ? undefined : look.marker && MARKER_SHAPE_VALUES.has(look.marker) ? look.marker : null);
  const size = next(rs?.size, look.size === undefined ? undefined : look.size !== null && rowSizeOk(String(look.size)) ? String(look.size) : null);
  return color || marker || size ? { ...rs, color, marker, size } : undefined;
}

/** Give `row` of dataset `id` the look, and turn row states on for `channel`. Returns false when it was refused. */
export function applyPointLook(id: string, channel: number, row: number, look: PointLook): boolean {
  const get = useApp.getState;
  const ds = get().datasets.find((d) => d.id === id);
  const n = ds?.data.time.length ?? 0;
  if (!ds || !Number.isInteger(row) || row < 0 || row >= n) return false;
  if (resolvePendingEdit(get, ds, "formatting a point", () => { applyPointLook(id, channel, row, look); })) return true;
  asOneEditStep(get, "format point", () => {
    get().recordHistory("format point");
    const rs = withPointLook(usableRowStyle(ds) ? ds.rowStyle : undefined, n, row, look);
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, rowStyle: rs ? { ...rs, ...(d.rowStyle?.legend ? { legend: d.rowStyle.legend } : {}) } : undefined } : d)) }));
    if (rs && !get().seriesStyles[channel]?.rowStates) get().setSeriesStyle(channel, { rowStates: true });
  });
  return true;
}
