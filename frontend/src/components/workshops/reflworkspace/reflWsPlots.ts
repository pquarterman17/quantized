// Reflectometry workspace: what the plot panes draw. Pure: no React, no store.
//
// Owner decisions (2026-12-21): several data sets go on ONE R(Q) plot and EACH
// DATA SET is offset by its own decade (the first at x1, the next at x10^-1,
// ...), and its fit curve and DREAM band are scaled with it. Residuals always
// sit in a strip under it, one strip with a per-set offset and a zero line for
// each set. The SLD pane shows one profile per (spin, sample), with a band
// when DREAM ran. Nothing is drawn over a plot: what a legend used to say is
// a chip in the pane header ("colour + name + x10^-k"), and a data set, its
// fit, its band, its residuals and its SLD profile all share one colour.
//
// A "data set" is one fitted curve (one entry of the response's `curves`), in
// the order the response lists them; its offset index is its position there.

import type { PlotPayload, PlotSeriesSpec } from "../../../lib/plotdata";
import type { RefLine } from "../../../lib/types";
import type { BandSpec, SeriesLook } from "../SmallUPlot";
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
  z: number[];
  nuclear: (number | null)[];
  magnetic: (number | null)[];
  angle: (number | null)[];
}

type Percentiles = Record<"lo95" | "lo68" | "median" | "hi68" | "hi95", (number | null)[]>;

/** A DREAM band on a data set's fitted points. */
export type WsRBand = Percentiles & { set?: string; spin: "+" | "-" | "+-" | "-+" | null; q: number[] };
export type WsSldBand = Percentiles & { set?: string; spin: "+" | "-" | "+-" | "-+" | null; stack?: string; z: number[] };

export interface WsPlotInput {
  curves: WsCurve[];
  sld: WsSldProfile[];
  rBands: WsRBand[];
  sldBands: WsSldBand[];
  /** Tilted or spin-flip fits only. */
  magnetic?: WsMagneticProfile[];
  weighting: Weighting;
  /** DREAM bands were estimated for a sample whose SLD is drawn as nuclear and magnetic profiles, where they are not drawn. */
  bandsNotDrawn?: boolean;
  /** The data and the model before any fit: no residuals exist yet. */
  preview?: boolean;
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
  magnetic_profiles?: { set?: string | null; z: number[]; nuclear: (number | null)[]; magnetic: (number | null)[]; angle: (number | null)[] }[];
}

export interface WsBandsLike {
  r_bands: (Percentiles & { set?: string | null; spin: "+" | "-" | "+-" | "-+" | null; q: number[] })[];
  sld_bands: (Percentiles & { set?: string | null; spin: "+" | "-" | "+-" | "-+" | null; stack?: string; z: number[] })[];
}

const DEFAULT_SET = "S1";

/** The magnetic profiles of a response, and the samples whose two spin profiles they replace. */
function magneticOf(list: WsResultLike["magnetic_profiles"]): { magnetic: WsMagneticProfile[]; replaced: Set<string> } {
  const magnetic = (list ?? []).map((m) => ({ ...m, set: m.set ?? DEFAULT_SET }));
  return { magnetic, replaced: new Set(magnetic.map((m) => m.set)) };
}

export function fromFitResult(res: WsResultLike, bands?: WsBandsLike | null): WsPlotInput {
  const { magnetic, replaced } = magneticOf(res.magnetic_profiles);
  return {
    weighting: res.weighting,
    curves: res.curves.map((c) => ({ ...c, set: c.set ?? DEFAULT_SET })),
    sld: res.sld_profiles.map((p) => ({ ...p, set: p.set ?? DEFAULT_SET })).filter((p) => !replaced.has(p.set)),
    rBands: (bands?.r_bands ?? []).map((b) => ({ ...b, set: b.set ?? undefined })),
    sldBands: (bands?.sld_bands ?? []).map((b) => ({ ...b, set: b.set ?? undefined })).filter((b) => !replaced.has(b.set ?? DEFAULT_SET)),
    ...(magnetic.length ? { magnetic } : {}),
    ...((bands?.sld_bands ?? []).some((b) => replaced.has(b.set ?? DEFAULT_SET)) ? { bandsNotDrawn: true } : {}),
  };
}

/** A saved fit's stored curves (no bands: the chains are never stored). */
export function fromSavedCurves(curves: SavedCurves, weighting: Weighting): WsPlotInput {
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

/** The palette position (colour) of data set `k`; the same one its chip shows. */
export function paletteIndex(k: number): number {
  return k % 8;
}

export function chipColour(k: number): string {
  return `var(--series-${paletteIndex(k) + 1})`;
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
  /** The whole chip as one string (tooltips, tests, accessible names). */
  text: string;
}

function chipText(name: string, exponent: number | null): string {
  return exponent ? `${name} x10^-${exponent}` : name;
}

/** Name of data set `i`: the curve's own label, led by its sample when several samples are fitted. */
export function dataSetName(curves: readonly WsCurve[], i: number): string {
  const c = curves[i];
  // A fit with a spin-flip channel: every chip is the cross section it is (++, +-, -+, --), the key of a four-curve plot.
  const keyed = curves.some((x) => x.spin === "+-" || x.spin === "-+") && curves.every((x) => x.spin) && new Set(curves.map((x) => `${x.set}|${x.spin}`)).size === curves.length;
  if (keyed) return [new Set(curves.map((x) => x.set)).size > 1 ? c.set : "", spinText(c.spin)].filter(Boolean).join(" ");
  return new Set(curves.map((x) => x.set)).size > 1 ? `${c.set} ${c.label}` : c.label;
}

/** The R(Q) header: one chip per data set, with its decade. */
export function rChips(input: WsPlotInput): HeaderChip[] {
  return input.curves.map((_, i) => {
    const name = dataSetName(input.curves, i);
    const exponent = i === 0 ? null : i;
    return { key: `r-${i}`, index: paletteIndex(i), name, exponent, text: chipText(name, exponent) };
  });
}

/** The colour of SLD profile `i`: its data set's (same sample and spin). A second profile of that data set
 *  (a mixture's second stack) takes a free colour, so the two curves can be told apart. */
export function sldColourIndex(input: WsPlotInput, i: number): number {
  const same = (x: { set: string; spin: "+" | "-" | "+-" | "-+" | null }) => x.set === input.sld[i].set && x.spin === input.sld[i].spin;
  const k = input.curves.findIndex(same);
  return paletteIndex(k >= 0 && input.sld.findIndex(same) === i ? k : input.curves.length + i);
}

/** An SLD profile is named as its data set is in the R(Q) chips ("S1 ++"); a profile with no data set says its sample and spin. */
export function sldName(input: WsPlotInput, p: WsSldProfile): string {
  const k = input.curves.findIndex((c) => c.set === p.set && c.spin === p.spin);
  if (k >= 0 && !p.stack) return dataSetName(input.curves, k);
  const many = new Set(input.sld.map((x) => x.set)).size > 1;
  return [many ? p.set : "", spinText(p.spin), p.stack ?? ""].filter(Boolean).join(" ") || p.set;
}

/** The SLD header: one chip per (spin, sample) profile. */
export function sldChips(input: WsPlotInput): HeaderChip[] {
  const spin = input.sld.map((p, i) => {
    const name = sldName(input, p);
    return { key: `sld-${i}`, index: sldColourIndex(input, i), name, exponent: null, text: name };
  });
  return [...spin, ...magneticKeys(input).flatMap((m) => m.chips)];
}

/** The nuclear and magnetic curves of a magnetic profile: names and palette positions (two free colours each). */
function magneticKeys(input: WsPlotInput): { profile: WsMagneticProfile; chips: HeaderChip[] }[] {
  const mags = input.magnetic ?? [];
  const many = mags.length > 1;
  return mags.map((profile, j) => {
    const at = input.curves.length + input.sld.length + 2 * j;
    const name = (what: string): string => (many ? `${profile.set} ${what}` : what);
    const chip = (key: string, index: number, what: string): HeaderChip => ({ key: `${key}-${j}`, index: paletteIndex(index), name: name(what), exponent: null, text: name(what) });
    return { profile, chips: [chip("nuclear", at, "nuclear"), chip("magnetic", at + 1, "magnetic")] };
  });
}

// ── column helpers ───────────────────────────────────────────────────────────

type Col = (number | null)[];

/** Sorted union of every x, and for each series its values on that union. */
function onUnion(xs: readonly (readonly number[])[]): { x: number[]; at: (i: number, ys: readonly (number | null)[]) => Col } {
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

const positive = (col: Col, f = 1): Col => col.map((v) => (v != null && v > 0 ? v * f : null));
const scaled = (col: Col, f: number): Col => col.map((v) => (v == null ? null : v * f));

/** The band that belongs to data set `i`: same sample and spin when named, else the same position. */
function bandFor<B extends { set?: string; spin: "+" | "-" | "+-" | "-+" | null }>(bands: readonly B[], c: WsCurve, i: number, sameLength: boolean): B | null {
  const named = bands.find((b) => b.set !== undefined && b.set === c.set && b.spin === c.spin);
  if (named) return named;
  return sameLength && bands[i] && bands[i].set === undefined ? bands[i] : null;
}

export interface PanelSpec {
  payload: PlotPayload;
  looks: SeriesLook[];
  bands: BandSpec[];
}

const BAND_95 = 18;
const BAND_68 = 32;

/** Push a band's four edge series (95% then 68%) and the bands that shade them. */
function addBand(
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

/** R(Q): every data set (points) and its fit (line), set k scaled by 10^-k, with its DREAM band when there is one. */
export function rPanel(input: WsPlotInput): PanelSpec | null {
  const { curves } = input;
  if (!curves.length) return null;
  const q = onUnion(curves.map((c) => c.q));
  const series: PlotSeriesSpec[] = [];
  const cols: Col[] = [];
  const looks: SeriesLook[] = [];
  const bands: BandSpec[] = [];
  const sameLength = input.rBands.length === curves.length;
  curves.forEach((c, i) => {
    const f = offsetFactor(i);
    const name = dataSetName(curves, i);
    series.push({ label: `${name} data`, unit: "", kind: "points" }, { label: `${name} fit`, unit: "", kind: "line" });
    cols.push(positive(q.at(i, c.r), f), positive(q.at(i, c.model), f));
    looks.push({ index: paletteIndex(i) }, { index: paletteIndex(i) });
    const b = bandFor(input.rBands, c, i, sameLength);
    if (b && b.q.length === c.q.length) {
      const idx = curves.indexOf(c);
      const at = (col: (number | null)[]) => positive(onUnionOf(q.x, b.q, col), f);
      addBand(series, cols, looks, bands, paletteIndex(idx), { lo95: at(b.lo95), hi95: at(b.hi95), lo68: at(b.lo68), hi68: at(b.hi68) });
    }
  });
  return { payload: { data: [q.x, ...cols], series, xLabel: "Q", xUnit: "Å⁻¹", yTitle: "R" }, looks, bands };
}

/** `ys` given on `xs`, placed on the union axis `x`. */
function onUnionOf(x: readonly number[], xs: readonly number[], ys: readonly (number | null)[]): Col {
  const pos = new Map(x.map((v, i) => [v, i]));
  const out: Col = x.map(() => null);
  xs.forEach((v, k) => {
    const y = ys[k];
    if (y != null && Number.isFinite(y)) out[pos.get(v) as number] = y;
  });
  return out;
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
  const zeros = curves.map((_, i) => (i === 0 ? 0 : -i * step));
  const series: PlotSeriesSpec[] = curves.map((_, i) => ({
    label: `${dataSetName(curves, i)} residual`,
    unit: residualUnit(weighting),
    kind: "points",
  }));
  const cols = curves.map((_, i) => scaled(q.at(i, res[i] as Col), 1).map((v) => (v == null ? null : v + zeros[i])));
  const n = curves.length;
  return {
    note: null,
    panel: {
      payload: { data: [q.x, ...cols], series, xLabel: "Q", xUnit: "Å⁻¹", yTitle: `residual (${residualUnit(weighting)})` },
      looks: curves.map((_, i) => ({ index: paletteIndex(i) })),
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

// ── SLD ──────────────────────────────────────────────────────────────────────

/** SLD(z): one profile per (spin, sample), a band behind it when DREAM ran. */
export function sldPanel(input: WsPlotInput): PanelSpec | null {
  const { sld } = input;
  const mags = magneticKeys(input);
  if (!sld.length && !mags.length) return null;
  const z = onUnion([...sld.map((p) => p.z), ...mags.map((m) => m.profile.z)]);
  const series: PlotSeriesSpec[] = [];
  const cols: Col[] = [];
  const looks: SeriesLook[] = [];
  const bands: BandSpec[] = [];
  const sameLength = input.sldBands.length === sld.length;
  sld.forEach((p, i) => {
    const index = sldColourIndex(input, i);
    const b = (() => {
      const named = input.sldBands.find((x) => x.set !== undefined && x.set === p.set && x.spin === p.spin && x.stack === p.stack);
      return named ?? (sameLength && input.sldBands[i]?.set === undefined ? input.sldBands[i] : null);
    })();
    if (b) {
      const at = (col: (number | null)[]) => onUnionOf(z.x, b.z, col);
      addBand(series, cols, looks, bands, index, { lo95: at(b.lo95), hi95: at(b.hi95), lo68: at(b.lo68), hi68: at(b.hi68) });
    }
    series.push({ label: `SLD ${sldName(input, p)}`, unit: "Å⁻²", kind: "line" });
    cols.push(z.at(i, p.sld));
    looks.push({ index });
  });
  mags.forEach((m, j) => {
    const [nuclear, magnetic] = m.chips;
    series.push({ label: `SLD ${nuclear.name}`, unit: "Å⁻²", kind: "line" }, { label: `SLD ${magnetic.name}`, unit: "Å⁻²", kind: "line" });
    cols.push(z.at(sld.length + j, m.profile.nuclear), z.at(sld.length + j, m.profile.magnetic));
    looks.push({ index: nuclear.index }, { index: magnetic.index });
  });
  return { payload: { data: [z.x, ...cols], series, xLabel: "z", xUnit: "Å", yTitle: "SLD (Å⁻²)" }, looks, bands };
}

/** The magnetisation angle against depth, degrees from the guide field: one curve per sample, below the SLD plot. */
export function anglePanel(input: WsPlotInput): PanelSpec | null {
  const mags = magneticKeys(input);
  if (!mags.length) return null;
  const z = onUnion(mags.map((m) => m.profile.z));
  const series: PlotSeriesSpec[] = mags.map((m) => ({ label: `angle ${m.profile.set}`, unit: "°", kind: "line" }));
  const cols = mags.map((m, j) => z.at(j, m.profile.angle));
  return { payload: { data: [z.x, ...cols], series, xLabel: "z", xUnit: "Å", yTitle: "angle (°)" }, looks: mags.map((m) => ({ index: m.chips[1].index })), bands: [] };
}
