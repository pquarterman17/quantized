// Reflectometry workspace: the worksheet behind an exported figure of SEVERAL data sets. The
// screen draws set k at x10^-k and its residuals one strip below the last (reflWsPlots.ts); the
// figure page must say the same thing, so this takes the very columns the screen builds
// (`rPanel`, `residualPanel`) and lays them in one worksheet on the union of the sets' Q:
//   per set: data, fit (R scaled by 10^-k), then one residual per set (shifted by -k step),
//   then one dR per set that has one (scaled like R).
// Pure: no React, no store.

import type { DataStruct } from "../../../lib/types";
import { fromSavedCurves, offsetFactor, rPanel, residualPanel, dataSetName, type WsPlotInput } from "./reflWsPlots";
import { timesTen } from "../../../lib/fitValueFormat";
import { dataSetsOf, setColourIndex, setOfCurve, type Spin } from "../../../lib/reflDataSets";
import type { SavedCurves } from "../reflectivity/reflFitRecord";
import type { Weighting } from "../reflectivity/reflFitData";
import { Q_AXIS } from "../reflectivity/reflAxisMeta";

export interface OffsetSet {
  /** The set's chip text on screen ("name x10^-k"). */
  label: string;
  /** Palette position, the colour the screen gives the set. */
  index: number;
  dataKey: number;
  fitKey: number;
  /** The residual column in the worksheet, or null when residuals are unknown. */
  residualKey: number | null;
  /** The dR column (scaled with R), or null. */
  errKey: number | null;
  exponent: number;
  /** The cross section this curve is (its mark and line look follow it). */
  spin: Spin;
}

export interface OffsetExport {
  data: DataStruct;
  sets: OffsetSet[];
  /** Where each set's residual zero line sits in the strip. */
  zeros: number[];
  /** Spacing of the strip, and its unit text. */
  step: number | null;
  unit: string | null;
}

/** The offset worksheet of a fit's curves, or null when there are fewer than two data sets. */
export function offsetExport(curves: { channels: readonly object[]; sld: readonly object[] }, weighting: Weighting): OffsetExport | null {
  const input: WsPlotInput = fromSavedCurves(curves as SavedCurves, weighting);
  const sets0 = dataSetsOf(input.curves);
  // Several curves: one worksheet and one R(Q) panel for all of them. Offsets are per DATA SET (a data set's cross sections share a decade).
  if (input.curves.length < 2) return null;
  const r = rPanel(input);
  if (!r) return null;
  const res = residualPanel(input).panel;
  const x = r.payload.data[0] as number[];
  const pos = new Map(x.map((v, i) => [v, i]));
  const cols: (number | null)[][] = [];
  const labels: string[] = [];
  const units: string[] = [];
  const push = (label: string, unit: string, col: readonly (number | null)[]): number => {
    cols.push([...col]);
    labels.push(label);
    units.push(unit);
    return cols.length - 1;
  };
  // The legend sits inside the plot, so a name every curve shares ("film.refl · ") is left to the page title.
  const full = input.curves.map((_c, i) => dataSetName(input.curves, i));
  const head = full[0].includes(" · ") ? full[0].slice(0, full[0].indexOf(" · ") + 3) : "";
  const short = head && full.every((n) => n.startsWith(head)) ? full.map((n) => n.slice(head.length)) : full;
  const sets: OffsetSet[] = input.curves.map((c, i) => {
    const name = short[i];
    const dataKey = push(`${name} data`, "", r.payload.data[1 + 2 * i] as (number | null)[]);
    const fitKey = push(`${name} fit`, "", r.payload.data[2 + 2 * i] as (number | null)[]);
    const ds = setOfCurve(sets0, i);
    // The decade and the colour are the DATA SET's: its cross sections share them.
    return { label: ds.index === 0 ? name : `${name} ${timesTen(-ds.index)}`, index: setColourIndex(ds), dataKey, fitKey, residualKey: null, errKey: null, exponent: ds.index, spin: c.spin };
  });
  if (res) sets.forEach((s, i) => (s.residualKey = push(`${dataSetName(input.curves, i)} residual`, res.unit, res.payload.data[1 + i] as (number | null)[])));
  input.curves.forEach((c, i) => {
    if (!c.dr || c.dr.length !== c.q.length) return;
    const col: (number | null)[] = x.map(() => null);
    c.q.forEach((q, k) => {
      const v = c.dr?.[k];
      if (v != null && Number.isFinite(v)) col[pos.get(q) as number] = v * offsetFactor(setOfCurve(sets0, i).index);
    });
    sets[i].errKey = push(`${dataSetName(input.curves, i)} dR`, "", col);
  });
  const data: DataStruct = {
    time: x,
    values: x.map((_, row) => cols.map((c) => c[row] ?? Number.NaN)),
    labels,
    units,
    metadata: { ...Q_AXIS, source: "reflectivity-fit", offsetByDecades: true },
  };
  return { data, sets, zeros: res?.zeros ?? [], step: res?.step ?? null, unit: res?.unit ?? null };
}
