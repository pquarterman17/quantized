// The columns a vector curve reads, laid out like the payload it is drawn over (plan item 55). The canvas reads them from the derived
// `vecRows` of the display style (`withVectors`, called by `Stage/usePlotPayload` in the marks chunk, as the per-point texts are); the
// export sends the channel indices and the server resolves them against the same rows (`calc/plotting.resolve_style_channels`).
// `a` is the end X (XYXY) or the angle (XYAM), `b` the end Y or the magnitude, `z` the colour column; `lo`/`hi` are the colour column's
// finite range over every row, as colour-by has it (the scale stays put when rows are hidden).
import { colormap, normalize } from "./colormap";
import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./seriesStyleTypes";
import type { Dataset } from "./types";
import { readVectors, type VectorLook } from "./vectorGeometry";

type Col = (number | null)[];
export interface VectorRows { a: Col; b: Col; z?: Col; lo?: number; hi?: number }
export type VectorRowsStyle = SeriesStyle & { vecRows?: VectorRows };

/** The rows `look` names, one per payload row; null when a column is gone or the payload's rows cannot be traced to the sheet's. */
function rowsOf(look: VectorLook, ds: Dataset, payload: Pick<PlotPayload, "data" | "rowIds" | "blockRows">): VectorRows | null {
  const n = ds.data.time.length;
  const len = payload.data[0]?.length ?? 0;
  const width = ds.data.values[0]?.length ?? 0;
  const cols = look.form === "xyxy" ? [look.x2!, look.y2!] : [look.angle!, look.mag!];
  if (n === 0 || cols.some((c) => c >= width) || (look.colorBy ?? 0) >= width) return null;
  const src = (i: number): number => (payload.rowIds ? payload.rowIds[i] : payload.blockRows ? i % payload.blockRows : i);
  if (!payload.rowIds && !payload.blockRows && len !== n) return null;
  const pick = (c: number): Col => Array.from({ length: len }, (_, i) => { const v = ds.data.values[src(i)]?.[c]; return Number.isFinite(v) ? v : null; });
  const out: VectorRows = { a: pick(cols[0]), b: pick(cols[1]) };
  if (look.colorBy != null) {
    out.z = pick(look.colorBy);
    let [lo, hi] = [Infinity, -Infinity];
    for (const row of ds.data.values) { const v = row[look.colorBy]; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    if (lo <= hi) [out.lo, out.hi] = [lo, hi];
  }
  return out;
}

/** `list` (display-series styles) with each vector curve's style carrying its resolved `vecRows`; the same array when none asks. */
export function withVectors(list: (SeriesStyle | undefined)[], plotted: readonly number[], ds: Dataset | null | undefined, payload: Pick<PlotPayload, "data" | "rowIds" | "blockRows">): (SeriesStyle | undefined)[] {
  if (!ds || !list.some((s) => s?.vectors)) return list;
  return list.map((s, i) => {
    const look = i < plotted.length ? readVectors(s) : null;
    const vecRows = look && rowsOf(look, ds, payload);
    return vecRows ? ({ ...s, vecRows } as VectorRowsStyle) : s;
  });
}

/** Row `i`'s colour from the colour column, or null (no finite value). One rule with colour-by (`colorScatterFill`). */
export function vectorRowColor(r: VectorRows, cmap: VectorLook["cmap"], i: number): string | null {
  const t = r.z && r.lo != null ? normalize(r.z[i] ?? NaN, r.lo, r.hi!, false) : null;
  if (t == null) return null;
  const [R, G, B] = colormap(cmap, t);
  return `rgb(${R}, ${G}, ${B})`;
}
