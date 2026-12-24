// Reflectometry workspace: what the plot panes draw. Pure: no React, no store.
//
// Owner decisions (2026-12-21, 2026-12-22): several data sets go on ONE R(Q) plot and EACH
// DATA SET is offset by its own decade (the first at x1, the next at x10^-1,
// ...), and its fit curve and DREAM band are scaled with it. The cross sections
// of ONE data set (++, --, +-, -+) are never offset from each other: they share
// the decade, the colour and the residual zero line, and differ by their mark
// (lib/reflDataSets.ts). Residuals sit in a strip under the R(Q) plot, one strip
// with a per-data-set offset and a zero line for each. The SLD pane is in
// reflWsSld.ts. A data set's name is written at its curves in its colour, and a chip in
// the pane header says the same ("colour + name + x10^-k").
//
// A "data set" is the curves of one sample (reflWsSets.ts); its offset index is
// its position among the data sets, in the order the response lists them.

import type { PlotSeriesSpec } from "../../../lib/plotdata";
import type { RefLine } from "../../../lib/types";
import type { BandSpec, EdgeLabel, SeriesLook } from "../SmallUPlot";
import { addBand, onUnion, onUnionOf, paletteIndex, type Col, type PanelSpec } from "./reflWsPlotKit";
import { anglePanel, constantAngle, magneticBands } from "./reflWsMagPlots";
import { timesTen } from "../../../lib/fitValueFormat";
import { crossLook, dataSetsOf, setColourIndex, setMarks, setOfCurve } from "../../../lib/reflDataSets";
import { displayCurves } from "../../../lib/reflDepth";
import type { SavedCurves } from "../reflectivity/reflFitRecord";
import type { Weighting } from "../reflectivity/reflFitData";
import { channelResiduals, RESIDUALS_NOT_STORED, residualUnit } from "../reflectivity/reflFitResiduals";

/** One data set's fitted points (a response curve, or a stored one). */
export interface WsCurve {
  label: string;
  spin: "+" | "-" | "+-" | "-+" | null;
  /** The sample the curve was fitted against ("S1" for a response that names none). */
  set: string;
  q: number[];
  r: number[];
  dr?: (number | null)[] | null;
  model: (number | null)[];
  residual?: (number | null)[];
}

export interface WsSldProfile {
  set: string;
  spin: "+" | "-" | "+-" | "-+" | null;
  stack?: string;
  z: number[];
  sld: (number | null)[];
}

/** A tilted or spin-flip fit's depth profile: nuclear SLD, magnetic SLD and the magnetisation angle in degrees
 *  from the guide field (null where a layer is not magnetic). It replaces the two spin profiles of its sample. */
export interface WsMagneticProfile {
  set: string;
  /** The stack of a mixture ("stack 2 · 25.0 %"): each stack of a mixture has its own profile. */
  stack?: string;
  z: number[];
  nuclear: (number | null)[];
  magnetic: (number | null)[];
  angle: (number | null)[];
}

type Percentiles = Record<"lo95" | "lo68" | "median" | "hi68" | "hi95", (number | null)[]>;

/** A DREAM band on a data set's fitted points. */
export type WsRBand = Percentiles & { set?: string; spin: "+" | "-" | "+-" | "-+" | null; q: number[] };
/** DREAM bands on a magnetic profile: its nuclear SLD, magnetic SLD and angle (the angle is null where no layer is magnetic). */
export interface WsMagBand {
  set?: string;
  /** "stack 1" / "stack 2" (the profile's label without its share). */
  stack?: string;
  z: number[];
  nuclear: Percentiles;
  magnetic: Percentiles;
  angle: Percentiles;
}
export type WsSldBand = Percentiles & { set?: string; spin: "+" | "-" | "+-" | "-+" | null; stack?: string; z: number[] };

export interface WsPlotInput {
  curves: WsCurve[];
  sld: WsSldProfile[];
  rBands: WsRBand[];
  sldBands: WsSldBand[];
  /** Tilted or spin-flip fits only. */
  magnetic?: WsMagneticProfile[];
  magBands?: WsMagBand[];
  weighting: Weighting;
  /** DREAM bands were estimated for a sample whose SLD is drawn as nuclear and magnetic profiles, where they are not drawn. */
  bandsNotDrawn?: boolean;
  /** The model as the table has it now (not a fit): drawn live, with the residuals against the data when data is bound. */
  preview?: boolean;
  /** Preview only: no data is bound, so the model is drawn alone and there are no residuals. */
  modelOnly?: boolean;
  /** Preview only: why the model could not be drawn (one sentence); the data points are shown alone. */
  notDrawn?: string;
  /** Preview only: the reduced chi-squared of the model's CURRENT values against the data (1/dR weighting), or null.
   *  The starting model's, never a fit result. */
  startingReducedChi2?: number | null;
}

/** The fit response as far as the plots read it (the workspace's extra `set` is optional). */
export interface WsResultLike {
  weighting: Weighting;
  curves: {
    label: string;
    spin: "+" | "-" | "+-" | "-+" | null;
    set?: string | null;
    q: number[];
    r: number[];
    dr: number[] | null;
    model: (number | null)[];
    residual: (number | null)[];
  }[];
  sld_profiles: { spin: "+" | "-" | "+-" | "-+" | null; set?: string | null; stack?: string; z: number[]; sld: (number | null)[] }[];
  magnetic_profiles?: { set?: string | null; stack?: string; z: number[]; nuclear: (number | null)[]; magnetic: (number | null)[]; angle: (number | null)[] }[];
}

export interface WsBandsLike {
  r_bands: (Percentiles & { set?: string | null; spin: "+" | "-" | "+-" | "-+" | null; q: number[] })[];
  sld_bands: (Percentiles & { set?: string | null; spin: "+" | "-" | "+-" | "-+" | null; stack?: string; z: number[] })[];
  magnetic_bands?: { set?: string | null; stack?: string; z: number[]; nuclear: Percentiles; magnetic: Percentiles; angle: Percentiles }[];
}

export { anglePanel, constantAngle, paletteIndex };
export { sldChips, sldPanel, sldColourIndex, sldName } from "./reflWsSld";
export type { PanelSpec };

const DEFAULT_SET = "S1";

/** The magnetic profiles of a response, and the samples whose two spin profiles they replace. */
function magneticOf(list: WsResultLike["magnetic_profiles"]): { magnetic: WsMagneticProfile[]; replaced: Set<string> } {
  const magnetic = (list ?? []).map((m) => ({ ...m, set: m.set ?? DEFAULT_SET }));
  return { magnetic, replaced: new Set(magnetic.map((m) => m.set)) };
}

export function fromFitResult(res: WsResultLike, bands?: WsBandsLike | null): WsPlotInput {
  const { magnetic, replaced } = magneticOf(res.magnetic_profiles);
  const magBands = (bands?.magnetic_bands ?? []).map((b) => ({ ...b, set: b.set ?? DEFAULT_SET }));
  return {
    weighting: res.weighting,
    curves: res.curves.map((c) => ({ ...c, set: c.set ?? DEFAULT_SET })),
    sld: res.sld_profiles.map((p) => ({ ...p, set: p.set ?? DEFAULT_SET })).filter((p) => !replaced.has(p.set)),
    rBands: (bands?.r_bands ?? []).map((b) => ({ ...b, set: b.set ?? undefined })),
    sldBands: (bands?.sld_bands ?? []).map((b) => ({ ...b, set: b.set ?? undefined })).filter((b) => !replaced.has(b.set ?? DEFAULT_SET)),
    ...(magnetic.length ? { magnetic } : {}),
    ...(magBands.length ? { magBands } : {}),
    ...(magneticBands(bands?.sld_bands ?? [], magnetic, magBands, replaced) ? { bandsNotDrawn: true } : {}),
  };
}

/** A saved fit's stored curves (no bands: the chains are never stored). */
export function fromSavedCurves(stored: SavedCurves, weighting: Weighting): WsPlotInput {
  const curves = displayCurves(stored); // an older record is read from the substrate too (lib/reflDepth.ts)
  const sets = curves as { channels: { set?: string }[]; sld: { set?: string }[] };
  const { magnetic, replaced } = magneticOf(curves.magnetic);
  return {
    weighting,
    curves: curves.channels.map((c, i) => ({ ...c, set: sets.channels[i]?.set ?? DEFAULT_SET })),
    sld: curves.sld.map((p, i) => ({ ...p, set: sets.sld[i]?.set ?? DEFAULT_SET })).filter((p) => !replaced.has(p.set)),
    rBands: [],
    sldBands: [],
    ...(magnetic.length ? { magnetic } : {}),
  };
}

// ── offsets and colours ──────────────────────────────────────────────────────

/** The factor data set `k` is drawn at: 1, 10^-1, 10^-2, ... */
export function offsetFactor(k: number): number {
  return Math.pow(10, -k);
}

export function chipColour(k: number): string {
  return `var(--series-${paletteIndex(k) + 1})`;
}

/** A series colour used as TEXT: the plot palette is tuned for lines, so mix in
 *  the text colour to keep 4.5:1 on both themes (WCAG 1.4.3). */
export function chipInk(k: number): string {
  return `color-mix(in oklab, ${chipColour(k)} 60%, var(--text))`;
}

/** "++", "--", "+-", "-+": a one-sign spin is a non-flip channel, a two-sign one a spin flip. */
const spinText = (spin: "+" | "-" | "+-" | "-+" | null): string => (spin ? (spin.length === 1 ? spin.repeat(2) : spin) : "");

export interface HeaderChip {
  key: string;
  /** Palette position: `chipColour` for the DOM, `seriesColor` for a canvas. */
  index: number;
  name: string;
  /** k of "x10^-k"; null for the first data set and for SLD profiles. */
  exponent: number | null;
  /** Drawn dashed (the second stack of a mixture, or a line that is not the chosen data set's). */
  dash?: boolean;
  /** A data set's cross sections as the marks they are drawn with ("●" filled, "○" open, ...). */
  marks?: { spin: string; glyph: string }[];
  /** A muted tint of the colour, and the dash is dotted (a nuclear profile of a data set that is not the chosen one). */
  muted?: boolean;
  dotted?: boolean;
  /** The colour is the plain ink, not a data set's (a nuclear profile every data set shares). */
  ink?: boolean;
  /** The whole chip as one string (tooltips, tests, accessible names). */
  text: string;
}

function chipText(name: string, exponent: number | null): string {
  return exponent ? `${name} ${timesTen(-exponent)}` : name;
}

/** Name of data set `i`: the curve's own label, led by its sample when several samples are fitted. */
export function dataSetName(curves: readonly WsCurve[], i: number): string {
  const c = curves[i];
  // A fit with a spin-flip channel: every chip is the cross section it is (++, +-, -+, --), the key of a four-curve plot.
  const keyed = curves.some((x) => x.spin === "+-" || x.spin === "-+") && curves.every((x) => x.spin) && new Set(curves.map((x) => `${x.set}|${x.spin}`)).size === curves.length;
  if (keyed) return [new Set(curves.map((x) => x.set)).size > 1 ? c.set : "", spinText(c.spin)].filter(Boolean).join(" ");
  return new Set(curves.map((x) => x.set)).size > 1 ? `${c.set} ${c.label}` : c.label;
}

/** The R(Q) header: one chip per data set, with its decade and the marks of its cross sections. */
export function rChips(input: WsPlotInput): HeaderChip[] {
  return dataSetsOf(input.curves).map((ds) => {
    const exponent = ds.index === 0 ? null : ds.index;
    const marks = setMarks(input.curves, ds);
    const text = `${chipText(ds.name, exponent)}${marks.length > 1 ? ` (${marks.map((m) => m.spin).join(", ")})` : ""}`;
    return { key: `r-${ds.index}`, index: setColourIndex(ds), name: ds.name, exponent, marks: marks.length > 1 ? marks.map((m) => ({ spin: m.spin, glyph: m.glyph })) : undefined, text };
  });
}

const positive = (col: Col, f = 1): Col => col.map((v) => (v != null && v > 0 ? v * f : null));

/** A model curve more than `DECADES` below the smallest data point is off the plot (a spin-flip model with no angle yet is practically
 *  zero, and would otherwise stretch the axis to 1e-35 and squash the data): those points are not drawn. */
const DECADES = 2;
function aboveData(model: Col, data: Col): Col {
  let lo = Infinity;
  for (const v of data) if (v != null && v > 0 && v < lo) lo = v;
  if (!Number.isFinite(lo)) return model;
  const floor = lo / 10 ** DECADES;
  return model.map((v) => (v != null && v < floor ? null : v));
}
const scaled = (col: Col, f: number): Col => col.map((v) => (v == null ? null : v * f));

/** The band that belongs to data set `i`: same sample and spin when named, else the same position. */
function bandFor<B extends { set?: string; spin: "+" | "-" | "+-" | "-+" | null }>(bands: readonly B[], c: WsCurve, i: number, sameLength: boolean): B | null {
  const named = bands.find((b) => b.set !== undefined && b.set === c.set && b.spin === c.spin);
  if (named) return named;
  return sameLength && bands[i] && bands[i].set === undefined ? bands[i] : null;
}


/** R(Q): every cross section (points) and its fit (line); data set k is scaled by 10^-k, its cross sections all alike, with its DREAM band when there is one. */
export function rPanel(input: WsPlotInput): PanelSpec | null {
  const { curves } = input;
  if (!curves.length) return null;
  const sets = dataSetsOf(curves);
  const q = onUnion(curves.map((c) => c.q));
  const series: PlotSeriesSpec[] = [];
  const cols: Col[] = [];
  const looks: SeriesLook[] = [];
  const bands: BandSpec[] = [];
  const labels: EdgeLabel[] = [];
  const sameLength = input.rBands.length === curves.length;
  curves.forEach((c, i) => {
    const ds = setOfCurve(sets, i);
    const f = offsetFactor(ds.index);
    const name = dataSetName(curves, i);
    const index = setColourIndex(ds);
    const look = crossLook(c.spin);
    series.push({ label: `${name} data`, unit: "", kind: "points" }, { label: `${name} fit`, unit: "", kind: "line" });
    const dataCol = positive(q.at(i, c.r), f);
    cols.push(dataCol, aboveData(positive(q.at(i, c.model), f), dataCol));
    looks.push({ index, shape: look.shape, hollow: look.hollow }, { index, width: look.width, dashArray: look.dash });
    // The data set's name is written level with where its first cross section's fit ends.
    if (ds.curves[0] === i) labels.push({ text: ds.index ? `${ds.name} ${timesTen(-ds.index)}` : ds.name, index, series: series.length - 1 });
    const b = bandFor(input.rBands, c, i, sameLength);
    if (b && b.q.length === c.q.length) {
      const at = (col: (number | null)[]) => positive(onUnionOf(q.x, b.q, col), f);
      addBand(series, cols, looks, bands, index, { lo95: at(b.lo95), hi95: at(b.hi95), lo68: at(b.lo68), hi68: at(b.hi68) });
    }
  });
  return { payload: { data: [q.x, ...cols], series, xLabel: "Q", xUnit: "Å⁻¹", yTitle: "R" }, looks, bands, labels };
}

// ── residual strip ───────────────────────────────────────────────────────────

const NICE = [1, 1.5, 2, 3, 5, 7.5, 10];

/** The smallest "nice" number >= x. */
export function niceUp(x: number): number {
  if (!(x > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const m = NICE.find((n) => n * p >= x * (1 - 1e-12)) ?? 10;
  return m * p;
}

export interface ResidualPanel extends PanelSpec {
  /** Spacing between one data set's zero line and the next. */
  step: number;
  /** The y value of each data set's zero line (0, -step, -2 step, ...). */
  zeros: number[];
  refLines: RefLine[];
  yTicks: { at: number[]; text: string[] };
  yRange: [number, number];
  unit: string;
}

export interface ResidualResult {
  panel: ResidualPanel | null;
  /** Why there is no strip although there are curves, or null. */
  note: string | null;
}

/** One strip: residual of data set k shifted by -k*step, a zero line at each shift. */
export function residualPanel(input: WsPlotInput): ResidualResult {
  const { curves, weighting } = input;
  if (!curves.length) return { panel: null, note: null };
  const res = curves.map((c) => channelResiduals(c, weighting));
  if (res.some((r) => r === null)) return { panel: null, note: RESIDUALS_NOT_STORED };
  const finite = res.flatMap((r) => (r as Col).filter((v): v is number => v != null && Number.isFinite(v)).map(Math.abs));
  const biggest = finite.reduce((m, v) => Math.max(m, v), 0);
  const half = niceUp(Math.max(weighting === "dr" ? 2 : 0.05, biggest * 1.05));
  const step = 2 * half;
  const q = onUnion(curves.map((c) => c.q));
  // One zero line per DATA SET: its cross sections share it.
  const sets = dataSetsOf(curves);
  const zeros = sets.map((ds) => (ds.index === 0 ? 0 : -ds.index * step));
  const zeroOf = (i: number): number => zeros[setOfCurve(sets, i).index];
  const series: PlotSeriesSpec[] = curves.map((_, i) => ({
    label: `${dataSetName(curves, i)} residual`,
    unit: residualUnit(weighting),
    kind: "points",
  }));
  const cols = curves.map((_, i) => scaled(q.at(i, res[i] as Col), 1).map((v) => (v == null ? null : v + zeroOf(i))));
  const n = sets.length;
  return {
    note: null,
    panel: {
      payload: { data: [q.x, ...cols], series, xLabel: "Q", xUnit: "Å⁻¹", yTitle: `residual (${residualUnit(weighting)})` },
      looks: curves.map((c, i) => ({ index: setColourIndex(setOfCurve(sets, i)), shape: crossLook(c.spin).shape, hollow: crossLook(c.spin).hollow })),
      bands: [],
      step,
      zeros,
      refLines: zeros.map((v, i) => ({ id: `zero-${i}`, axis: "y" as const, value: v })),
      yTicks: { at: zeros, text: zeros.map(() => "0") },
      yRange: [-(n - 1) * step - half, half],
      unit: residualUnit(weighting),
    },
  };
}
