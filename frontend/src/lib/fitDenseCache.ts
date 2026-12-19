// Remembers the dense grid of a fit curve by what the curve IS, so a figure document that captured the fit (lib/figureOverlays,
// which keeps its rows only: the grid is never saved) draws it smooth again. The Figure Builder and every plot window's
// export read the document's copy, not the store's live overlay; without this they would draw the rows the canvas no
// longer does. Keyed by the dataset, the curve's binding and a digest of its values, so only the very same curve
// (a captured clone has equal values) gets it, and a refit, an edit or another dataset's fit never does. Bounded; lost on reload,
// when the grid is derived again (store/overlayRestore, store/windowOverlays.smoothSeeded) and remembered anew. Pure lib.

import type { DenseFit, FitOverlay, OverlayBinding } from "./fitTypes";

const LIMIT = 24;
const cache = new Map<string, DenseFit>();

type Num = number | null;

function digest(y: readonly (Num | undefined)[]): string {
  let h = 0x811c9dc5;
  const buf = new Float64Array(1);
  const words = new Uint32Array(buf.buffer);
  for (const v of y) {
    buf[0] = typeof v === "number" && Number.isFinite(v) ? v : Number.NaN;
    h = Math.imul(h ^ words[0]!, 0x01000193);
    h = Math.imul(h ^ words[1]!, 0x01000193);
  }
  return `${y.length}.${(h >>> 0).toString(16)}`;
}

const keyOf = (datasetId: string, b: OverlayBinding, y: readonly (Num | undefined)[]): string => `${datasetId}|${b.yKey}|${b.xKey}|${digest(y)}`;

/** Remember `o`'s grid (a no-op for a curve with none). */
export function rememberDense(o: Pick<FitOverlay, "datasetId" | "binding" | "y" | "dense">): void {
  if (!o.dense || !o.binding) return;
  const key = keyOf(o.datasetId, o.binding, o.y);
  cache.delete(key);
  cache.set(key, o.dense);
  if (cache.size > LIMIT) cache.delete(cache.keys().next().value!);
}

/** The grid remembered for this curve, fitted to `bandLen` band / component entries (a grid whose edges the curve does not have
 *  loses them; one the curve has more of than the grid is none), or undefined. */
export function recallDense(datasetId: string, b: OverlayBinding, y: readonly Num[], bandLen: number): DenseFit | undefined {
  const d = cache.get(keyOf(datasetId, b, y));
  if (!d) return undefined;
  const have = d.edges?.length ?? 0;
  if (have === bandLen) return d;
  if (bandLen === 0) {
    const { edges: _edges, ...grid } = d;
    return grid;
  }
  return undefined;
}
