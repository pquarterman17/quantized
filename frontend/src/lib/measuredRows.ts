// WHICH ROWS OF A SHEET WERE REALLY MEASURED FOR A CURVE (SIMS elements with their own depths).
//
// A paired SIMS export gives every element its own depths; a sheet has one x column, so the importer (`io/sims.py`) uses
// every measured depth as a row and fills an element's other rows on the straight line between its own neighbours. The
// element's own depths ride in `metadata.sims_own_depths` ({ label: depths }, `quantized/sims_depths.py`). A row whose depth
// is not one of them is FILLER for that element: it is neither a measured point nor part of the curve.
//
// The plot draws each element through its own measured points: filler rows are `undefined` in the payload (the line joins the
// kept points, as it does across the rows a curve's "every n-th row" leaves out, `lib/plotRowWindow.ts`), and in an export
// they are named in the curve's `skip_rows` (`lib/figureMeasuredRows.ts`). A genuinely missing cell is not filler and still
// breaks the line.
//
// The matching rule is the backend's (`sims_depths.measured_masks`): depths, not row numbers, so it survives sorted or deleted
// rows; a column with no record, a label that is not unique, or a record most of whose in-range depths are gone is not
// matched, and every row of it counts as a point.

import { mapColumn } from "./plotColumnOps";
import type { PlotPayload } from "./plotdata";
import type { DataStruct } from "./types";

export const OWN_DEPTHS_KEY = "sims_own_depths";

/** Fewer measured points than this across a curve and its markers are drawn by default (the line alone hides where they are). */
export const SPARSE_POINTS = 40;

const cache = new WeakMap<DataStruct, Map<number, Uint8Array> | null>();

/** Channel -> its measured rows (1 = measured), for the channels the sheet's record still fits; null when none. */
export function measuredRows(data: DataStruct | null | undefined): Map<number, Uint8Array> | null {
  if (!data) return null;
  if (cache.has(data)) return cache.get(data) ?? null;
  const own = data.metadata?.[OWN_DEPTHS_KEY];
  let out: Map<number, Uint8Array> | null = null;
  if (own && typeof own === "object" && !Array.isArray(own)) {
    const x = data.time;
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of x) {
      if (Number.isFinite(v)) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    const have = new Set<number>();
    for (const v of x) if (Number.isFinite(v)) have.add(v);
    const found = new Map<number, Uint8Array>();
    data.labels.forEach((label, c) => {
      const depths = (own as Record<string, unknown>)[label];
      if (!Array.isArray(depths) || data.labels.indexOf(label) !== data.labels.lastIndexOf(label)) return;
      const want = new Set<number>(depths.filter((d): d is number => typeof d === "number"));
      let inRange = 0;
      let hit = 0;
      for (const d of want) {
        if (d >= lo && d <= hi) {
          inRange++;
          if (have.has(d)) hit++;
        }
      }
      if (hit < 2 || 2 * hit <= inRange) return;
      found.set(c, Uint8Array.from(x, (v) => (want.has(v) ? 1 : 0)));
    });
    out = found.size ? found : null;
  }
  cache.set(data, out);
  return out;
}

/** The payload with each plotted curve's filler rows `undefined` (drawn across, never a point), or the same object when no
 *  curve has any. `plotted[s]` is the channel of payload series `s`; overlays after them are untouched. Fails closed: a payload
 *  whose rows cannot be mapped back to the sheet is returned as it is. */
export function bridgeUnmeasured(payload: PlotPayload, plotted: readonly number[], data: DataStruct | null | undefined): PlotPayload {
  const masks = measuredRows(data);
  if (!masks || payload.blockRows) return payload;
  const cols = payload.data as ArrayLike<number | null>[];
  const n = cols[0]?.length ?? 0;
  if (!payload.rowIds && n !== data!.time.length) return payload;
  const rowIds = payload.rowIds;
  let changed = false;
  const next = cols.map((col, j) => {
    const mask = j > 0 && j - 1 < plotted.length && !payload.series[j - 1]?.overlay ? masks.get(plotted[j - 1]) : undefined;
    if (!mask) return col;
    changed = true;
    return mapColumn(col, (v, i) => (mask[rowIds ? rowIds[i] : i] ? v : (undefined as unknown as null)));
  });
  return changed ? { ...payload, data: next as PlotPayload["data"] } : payload;
}

/** The channels whose measured points are few enough (under `SPARSE_POINTS`) that their markers should show by default. */
export function sparseChannels(data: DataStruct | null | undefined): number[] {
  const masks = measuredRows(data);
  if (!masks) return [];
  const out: number[] = [];
  for (const [c, mask] of masks) {
    let n = 0;
    for (let r = 0; r < mask.length; r++) if (mask[r] && Number.isFinite(data!.values[r]?.[c])) n++;
    if (n > 0 && n < SPARSE_POINTS) out.push(c);
  }
  return out.sort((a, b) => a - b);
}

/** The rows that are points of every curve in `channels` read together (null in `channels` = the X/time column), for an analysis:
 *  a SIMS element with its own depths contributes its measured rows, any other column every row. `mask` null = every row counts.
 *  The general tools (Curve Fit, the Analysis Center, the ROI gadgets) read a curve through this, the rule the SIMS window measures
 *  by (`sims_depths.measured_values`), so a filled row is never a point of a fit or a sum. Fails closed: two elements measured at
 *  different depths share no measured row, so reading them together is refused with the reason, never paired with filler. */
export function curvePointRows(
  data: DataStruct | null | undefined,
  channels: readonly (number | null)[],
): { mask: Uint8Array | null; refusal: string | null } {
  const masks = measuredRows(data);
  if (!masks) return { mask: null, refusal: null };
  let mask: Uint8Array | null = null;
  let first = -1;
  for (const c of new Set(channels)) {
    const own = c === null ? undefined : masks.get(c);
    if (!own) continue;
    if (mask && own.some((v, r) => v !== mask![r])) {
      const name = (k: number) => data!.labels[k] || `Column ${k + 1}`;
      return { mask: null, refusal: `${name(first)} and ${name(c!)} were measured at different depths, so no row holds a measured point of both: analyse them one at a time` };
    }
    if (!mask) {
      mask = own;
      first = c!;
    }
  }
  return { mask, refusal: null };
}

/** `rows` of the sheet kept for channel `channel`: only its measured ones when it has its own depths, so a
 *  series built from them leaves every filled row `undefined` and its line joins across. */
export function measuredOnly(data: DataStruct | null | undefined, channel: number, rows: readonly number[]): readonly number[] {
  const mask = measuredRows(data)?.get(channel);
  return mask ? rows.filter((r) => mask[r]) : rows;
}
