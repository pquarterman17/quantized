// Reflectometry workspace: the small helpers every plot panel is built from (palette position, the union of several x
// axes, a DREAM band's four edge series). Pure: no React, no store.

import type { PlotPayload, PlotSeriesSpec } from "../../../lib/plotdata";
import type { BandSpec, EdgeLabel, SeriesLook } from "../SmallUPlot";

/** The palette position (colour) of data set `k`; the same one its chip shows. */
export function paletteIndex(k: number): number {
  return k % 8;
}

export interface PanelSpec {
  payload: PlotPayload;
  looks: SeriesLook[];
  bands: BandSpec[];
  /** The names written at the end of the curves, in their colours. */
  labels?: EdgeLabel[];
}

export type Col = (number | null)[];

/** Sorted union of every x, and for each series its values on that union. */
export function onUnion(xs: readonly (readonly number[])[]): { x: number[]; at: (i: number, ys: readonly (number | null)[]) => Col } {
  // levels-allowlist: the sorted union of measured Q (or z) points of the data
  // sets, a continuous axis, never a column's category levels.
  const x = [...new Set(xs.flat())].sort((a, b) => a - b);
  const pos = new Map(x.map((v, i) => [v, i]));
  return {
    x,
    at: (i, ys) => {
      const out: Col = x.map(() => null);
      xs[i].forEach((v, k) => {
        const y = ys[k];
        out[pos.get(v) as number] = y == null || !Number.isFinite(y) ? null : y;
      });
      return out;
    },
  };
}

const BAND_95 = 18;
const BAND_68 = 32;

/** Push a band's four edge series (95% then 68%) and the bands that shade them. */
export function addBand(
  series: PlotSeriesSpec[],
  cols: Col[],
  looks: SeriesLook[],
  bands: BandSpec[],
  index: number,
  edges: { lo95: Col; hi95: Col; lo68: Col; hi68: Col },
): void {
  const at = series.length;
  for (const [name, col] of [["lo95", edges.lo95], ["hi95", edges.hi95], ["lo68", edges.lo68], ["hi68", edges.hi68]] as const) {
    series.push({ label: `band ${name}`, unit: "", kind: "line", legend: "" });
    cols.push(col);
    looks.push({ index, edge: true });
  }
  bands.push({ hi: at + 1, lo: at, index, alphaPct: BAND_95 }, { hi: at + 3, lo: at + 2, index, alphaPct: BAND_68 });
}

/** `ys` given on `xs`, placed on the union axis `x`. */
export function onUnionOf(x: readonly number[], xs: readonly number[], ys: readonly (number | null)[]): Col {
  const pos = new Map(x.map((v, i) => [v, i]));
  const out: Col = x.map(() => null);
  xs.forEach((v, k) => {
    const y = ys[k];
    const at = pos.get(v);
    if (at !== undefined && y != null && Number.isFinite(y)) out[at] = y;
  });
  return out;
}

