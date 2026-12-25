// Reflectometry workspace: the magnetic depth profiles a tilted or spin-flip fit draws, one set of curves per STACK of
// a mixture (the two magnetic domains of a sample). Pure: no React, no store.
//
// Each stack has a nuclear curve, a magnetic curve and an angle curve. A stack gets its own two colours, and the second
// stack is drawn dashed, so two equal nuclear profiles show as two interleaved curves and never as a missing one. Every
// curve is a chip of the pane header (colour, dashed or not, name with the stack and its share of the area). A DREAM
// band is drawn behind each curve it has one for.

import type { PlotSeriesSpec } from "../../../lib/plotdata";
import type { BandSpec, SeriesLook } from "../SmallUPlot";
import { addBand, onUnion, onUnionOf, paletteIndex, type Col, type PanelSpec } from "./reflWsPlotKit";
import { DEPTH_NAME } from "../../../lib/reflDepth";
import { dataSetsOf, setColourIndex } from "../../../lib/reflDataSets";
import type { HeaderChip, WsMagBand, WsMagneticProfile, WsPlotInput } from "./reflWsPlots";

export interface MagKey {
  profile: WsMagneticProfile;
  /** [nuclear, magnetic]. */
  chips: [HeaderChip, HeaderChip];
  /** The second stack of a mixture: drawn dashed. */
  dash: boolean;
  band: WsMagBand | null;
}

/** "stack 2 · 25.0 %" is "stack 2" in a band. */
const stackOf = (label: string | undefined): string | undefined => label?.split(" · ")[0];

/** The curves of each magnetic profile: names, palette positions (two free colours per profile) and band. */
export function magneticKeys(input: WsPlotInput): MagKey[] {
  const mags = input.magnetic ?? [];
  const many = new Set(mags.map((m) => m.set)).size > 1;
  return mags.map((profile, j) => {
    const ds = dataSetsOf(input.curves).find((x) => x.set === profile.set);
    const colour = ds ? setColourIndex(ds) : j;
    const dash = stackOf(profile.stack) === "stack 2";
    const name = (what: string): string => [many ? profile.set : "", what, profile.stack ?? ""].filter(Boolean).join(" ");
    const chip = (key: string, index: number, what: string): HeaderChip => ({ key: `${key}-${j}`, index: paletteIndex(index), name: name(what), exponent: null, text: name(what), ...(dash ? { dash: true } : {}) });
    const band = input.magBands?.find((b) => b.set === profile.set && b.stack === stackOf(profile.stack)) ?? null;
    return { profile, chips: [chip("nuclear", colour, "nuclear"), chip("magnetic", colour, "magnetic")], dash, band };
  });
}

interface Acc {
  series: PlotSeriesSpec[];
  cols: Col[];
  looks: SeriesLook[];
  bands: BandSpec[];
}

const edges = (z: readonly number[], at: readonly number[], b: WsMagBand["nuclear"]) => ({
  lo95: onUnionOf(z, at, b.lo95),
  hi95: onUnionOf(z, at, b.hi95),
  lo68: onUnionOf(z, at, b.lo68),
  hi68: onUnionOf(z, at, b.hi68),
});

/** Add the nuclear and magnetic curves (bands first, so a curve is drawn over its own band) to the SLD panel. */
export function magneticSeries(mags: MagKey[], z: ReturnType<typeof onUnion>, acc: Acc): void {
  mags.forEach((m) => {
    const [nuclear, magnetic] = m.chips;
    const at = m.profile.z;
    if (m.band) {
      addBand(acc.series, acc.cols, acc.looks, acc.bands, nuclear.index, edges(z.x, m.band.z, m.band.nuclear));
      addBand(acc.series, acc.cols, acc.looks, acc.bands, magnetic.index, edges(z.x, m.band.z, m.band.magnetic));
    }
    acc.series.push({ label: `SLD ${nuclear.name}`, unit: "Å⁻²", kind: "line" }, { label: `SLD ${magnetic.name}`, unit: "Å⁻²", kind: "line" });
    acc.cols.push(onUnionOf(z.x, at, m.profile.nuclear), onUnionOf(z.x, at, m.profile.magnetic));
    acc.looks.push({ index: nuclear.index, ...(m.dash ? { dash: true } : {}) }, { index: magnetic.index, ...(m.dash ? { dash: true } : {}) });
  });
}

/** The best-fit angle on the turn its band is drawn on. A band near antiparallel runs past ±180 (a best fit of -179 is its
 *  181), so each layer (a run of one angle) is moved by whole turns to within half a turn of the middle of the band's median
 *  over that layer's depths. */
function onBandTurn(z: readonly number[], angle: readonly (number | null)[], band: WsMagBand): (number | null)[] {
  const out = [...angle];
  for (let from = 0, to = 0; from < out.length; from = to) {
    for (to = from + 1; to < out.length && angle[to] === angle[from]; to++);
    const a = angle[from];
    if (a == null) continue;
    const inside = band.angle.median.filter((v, k): v is number => v != null && band.z[k] >= z[from] && band.z[k] <= z[to - 1]).sort((x, y) => x - y);
    if (!inside.length) continue;
    out.fill(a + 360 * Math.round((inside[Math.floor(inside.length / 2)] - a) / 360), from, to);
  }
  return out;
}

/** The magnetisation angle against depth, degrees from the guide field: one curve per stack, below the SLD plot. */
export function anglePanel(input: WsPlotInput): PanelSpec | null {
  const mags = magneticKeys(input);
  if (!mags.length) return null;
  const z = onUnion([...mags.map((m) => m.profile.z), ...mags.flatMap((m) => (m.band ? [m.band.z] : []))]);
  const acc: Acc = { series: [], cols: [], looks: [], bands: [] };
  mags.forEach((m) => {
    const index = m.chips[1].index;
    if (m.band) addBand(acc.series, acc.cols, acc.looks, acc.bands, index, edges(z.x, m.band.z, m.band.angle));
    acc.series.push({ label: `angle ${[m.profile.set, m.profile.stack].filter(Boolean).join(" ")}`, unit: "°", kind: "line" });
    acc.cols.push(onUnionOf(z.x, m.profile.z, m.band ? onBandTurn(m.profile.z, m.profile.angle, m.band) : m.profile.angle));
    acc.looks.push({ index, ...(m.dash ? { dash: true } : {}) });
  });
  // The angle is blank outside the magnetic layers, and a plot trims its x range to where something is drawn. This plot shares
  // its depth axis with the SLD profile (linkX), so a hidden line over the whole range keeps the two the same width.
  acc.series.push({ label: "depth range", unit: "°", kind: "line", legend: "" });
  acc.cols.push(z.x.map(() => 0));
  acc.looks.push({ index: 0, edge: true });
  return { payload: { data: [z.x, ...acc.cols], series: acc.series, xLabel: DEPTH_NAME, xUnit: "Å", yTitle: "angle (°)" }, looks: acc.looks, bands: acc.bands };
}

/** The one angle every magnetic layer has, in degrees, when the angle is the same everywhere (a second domain's, or none at all:
 *  null), or undefined when it changes along the depth or between data sets: only then is a plot of it worth the room. */
export function constantAngle(input: WsPlotInput): number | null | undefined {
  const values = magneticKeys(input).flatMap((m) => m.profile.angle.filter((v): v is number => v != null && Number.isFinite(v)));
  if (values.length === 0) return null;
  const lo = Math.min(...values);
  return Math.max(...values) - lo < 1e-6 ? Number(lo.toPrecision(6)) : undefined;
}

/** DREAM bands exist for a sample drawn as magnetic profiles (its two spin profiles are replaced) but none of them is a
 *  magnetic band: the pane then says the bands are not drawn. */
export function magneticBands(
  sldBands: readonly { set?: string | null }[],
  _magnetic: readonly WsMagneticProfile[],
  magBands: readonly WsMagBand[],
  replaced: ReadonlySet<string>,
): boolean {
  const covered = new Set(magBands.map((b) => b.set));
  return sldBands.some((b) => replaced.has(b.set ?? "S1") && !covered.has(b.set ?? "S1"));
}

/** One short sentence when the stacks of a sample have the same nuclear profile (the two curves then lie together), else null. */
export function sharedNuclearNote(input: WsPlotInput): string | null {
  const mags = input.magnetic ?? [];
  for (const a of mags) {
    const b = mags.find((x) => x !== a && x.set === a.set);
    if (!b || a.nuclear.length !== b.nuclear.length) continue;
    const scale = a.nuclear.reduce<number>((m, v) => Math.max(m, Math.abs(v ?? 0)), 0) || 1;
    if (a.nuclear.every((v, i) => Math.abs((v ?? 0) - (b.nuclear[i] ?? 0)) <= 1e-9 * scale)) return "The two stacks have the same nuclear profile, so their nuclear curves lie on top of each other.";
  }
  return null;
}
