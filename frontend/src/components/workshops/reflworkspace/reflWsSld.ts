// Reflectometry workspace: the SLD plot. Pure: no React, no store.
//
// Against the distance from the substrate surface (lib/reflDepth.ts). The NUCLEAR SLD is on the left axis, in 10^-6 Å^-2; the
// MAGNETIC SLD is on its own right axis, one line per data set in its colour, in the unit the view setting names
// (lib/reflMagUnit.ts; the stored values stay in Å^-2). The chosen data set's line is solid and heavier, the others thin
// and dashed. The nuclear profile every data set shares is one line in the plain ink; a data set with a nuclear profile of
// its own gets a line in its colour.
//
// Where the fit reports the nuclear and magnetic profiles (a tilted or spin-flip model) they are drawn as they are. A
// collinear polarised model reports one profile per spin state, rho +- rhoM: the nuclear profile is their mean and the
// magnetic profile half their difference. With a DREAM band on those spin profiles they stay as the two profiles the bands
// belong to (a band of a mean is not a mean of bands).

import type { PlotSeriesSpec } from "../../../lib/plotdata";
import { MAG_UNIT_LABEL, perAngstromSq, type MagUnit } from "../../../lib/reflMagUnit";
import type { BandSpec, SeriesLook } from "../SmallUPlot";
import { addBand, onUnion, onUnionOf, type Col, type PanelSpec } from "./reflWsPlotKit";
import { magneticKeys } from "./reflWsMagPlots";
import { dataSetsOf, setColourIndex, type WsDataSet } from "../../../lib/reflDataSets";
import type { HeaderChip, WsMagBand, WsPlotInput, WsSldProfile } from "./reflWsPlots";

/** What the SLD plot is told besides the fit: which data set is the chosen one and the unit the magnetic SLD is shown in. */
export interface SldView {
  /** The chosen data set's sample id; absent means the first. */
  chosen?: string;
  unit: MagUnit;
}

const NUCLEAR_SCALE = 1e6;
const SAME = 1e-9;

interface Line {
  key: string;
  name: string;
  axis: 0 | 1;
  /** The data set's colour position, or null for the plain ink. */
  index: number | null;
  setId: string;
  dash: boolean;
  /** The chosen data set's line (or the shared nuclear line): heavy and solid. */
  heavy: boolean;
  /** A nuclear profile (the plain ink, or a muted tint of its data set's colour when data sets differ). */
  nuclear?: boolean;
  /** A muted tint of the data set's colour, drawn dotted. */
  muted?: boolean;
  z: number[];
  values: (number | null)[];
  /** DREAM band edges belonging to this line (on the same axis), when there is one. */
  band?: { z: number[]; p: Record<"lo95" | "lo68" | "hi68" | "hi95", (number | null)[]>; scale: number };
}

const scaleCol = (col: readonly (number | null)[], f: number): (number | null)[] => col.map((v) => (v == null ? null : v * f));
const percentiles = (b: WsMagBand["nuclear"], f: number) => ({ lo95: scaleCol(b.lo95, f), lo68: scaleCol(b.lo68, f), hi68: scaleCol(b.hi68, f), hi95: scaleCol(b.hi95, f) });
const sameValues = (a: readonly (number | null)[], b: readonly (number | null)[]): boolean => {
  if (a.length !== b.length) return false;
  const scale = a.reduce<number>((m, v) => Math.max(m, Math.abs(v ?? 0)), 0) || 1;
  return a.every((v, i) => Math.abs((v ?? 0) - (b[i] ?? 0)) <= SAME * scale);
};

/** The lines of the plot, from the fit's profiles. */
function linesOf(input: WsPlotInput, view: SldView, sets: WsDataSet[]): Line[] {
  const chosen = view.chosen && sets.some((s) => s.set === view.chosen) ? view.chosen : sets[0]?.set;
  const f = perAngstromSq(view.unit);
  const out: Line[] = [];
  const ofSet = (set: string): WsDataSet | undefined => sets.find((s) => s.set === set);
  const colour = (set: string): number | null => {
    const ds = ofSet(set);
    return ds ? setColourIndex(ds) : null;
  };
  const nameOf = (set: string): string => ofSet(set)?.name ?? set;
  const several = sets.length > 1;
  // Tilted or spin-flip profiles, as the fit reports them.
  const mags = magneticKeys(input);
  for (const m of mags) {
    const p = m.profile;
    const stack = p.stack ? ` ${p.stack}` : "";
    const heavy = p.set === chosen;
    const dash = !heavy || m.dash;
    out.push(
      { key: `n-${out.length}`, nuclear: true, name: `${several ? `${nameOf(p.set)} ` : ""}nuclear${stack}`, axis: 0, index: colour(p.set), setId: p.set, dash: m.dash, heavy, z: p.z, values: scaleCol(p.nuclear, NUCLEAR_SCALE), band: m.band ? { z: m.band.z, p: percentiles(m.band.nuclear, NUCLEAR_SCALE), scale: 1 } : undefined },
      { key: `m-${out.length}`, name: `${several ? `${nameOf(p.set)} ` : ""}magnetic${stack}`, axis: 1, index: colour(p.set), setId: p.set, dash, heavy, z: p.z, values: scaleCol(p.magnetic, f), band: m.band ? { z: m.band.z, p: percentiles(m.band.magnetic, f), scale: 1 } : undefined },
    );
  }
  // Collinear profiles: one per spin state of a sample (and of a stack).
  const bySet = new Map<string, WsSldProfile[]>();
  for (const p of input.sld) bySet.set(p.set, [...(bySet.get(p.set) ?? []), p]);
  for (const [set, profiles] of bySet) {
    const banded = input.sldBands.some((b) => (b.set ?? "S1") === set);
    const stacks = [...new Set(profiles.map((p) => p.stack ?? ""))];
    for (const stack of stacks) {
      const mine = profiles.filter((p) => (p.stack ?? "") === stack);
      const up = mine.find((p) => p.spin === "+");
      const down = mine.find((p) => p.spin === "-");
      const tag = stack ? ` ${stack}` : "";
      const heavy = set === chosen;
      if (up && down && up.z.length === down.z.length && !banded) {
        const mean = up.sld.map((v, i) => (v == null || down.sld[i] == null ? null : (v + (down.sld[i] as number)) / 2));
        const half = up.sld.map((v, i) => (v == null || down.sld[i] == null ? null : (v - (down.sld[i] as number)) / 2));
        out.push(
          { key: `n-${out.length}`, nuclear: true, name: `${several ? `${nameOf(set)} ` : ""}nuclear${tag}`, axis: 0, index: colour(set), setId: set, dash: stack.startsWith("stack 2"), heavy, z: up.z, values: scaleCol(mean, NUCLEAR_SCALE) },
          { key: `m-${out.length}`, name: `${several ? `${nameOf(set)} ` : ""}magnetic${tag}`, axis: 1, index: colour(set), setId: set, dash: !heavy || stack.startsWith("stack 2"), heavy, z: up.z, values: scaleCol(half, f) },
        );
        continue;
      }
      for (const p of mine) {
        const band = input.sldBands.find((b) => (b.set ?? "S1") === set && b.spin === p.spin && b.stack === p.stack);
        const spin = p.spin ? (p.spin.length === 1 ? p.spin.repeat(2) : p.spin) : "";
        out.push({
          key: `s-${out.length}`,
          name: [several ? nameOf(set) : "", spin, p.stack ?? ""].filter(Boolean).join(" ") || "SLD",
          axis: 0,
          index: colour(set),
          setId: set,
          dash: (p.stack ?? "").startsWith("stack 2"),
          heavy,
          z: p.z,
          values: scaleCol(p.sld, NUCLEAR_SCALE),
          band: band ? { z: band.z, p: percentiles(band, NUCLEAR_SCALE), scale: 1 } : undefined,
        });
      }
    }
  }
  return inkNuclear(out, sets.length, chosen);
}

/** The nuclear SLD is ALWAYS the plain ink, the magnetic SLD always the data set's colour. Where the data sets have nuclear
 *  profiles of their own (the same stack, different numbers) the chosen data set's is the ink and the others are a muted
 *  tint of their colour, dotted (the magnetic ones are dashed), so the two kinds are told apart by style as well. */
function inkNuclear(lines: Line[], setCount: number, chosen: string | undefined): Line[] {
  const nuclear = lines.filter((l) => l.nuclear && !l.band);
  const tagOf = (l: Line): string => l.name.replace(/^.*?nuclear/, "nuclear");
  const out: Line[] = [];
  const done = new Set<string>();
  for (const l of lines) {
    if (!l.nuclear || l.band) {
      out.push(l);
      continue;
    }
    const tag = tagOf(l);
    if (done.has(tag)) continue;
    const peers = nuclear.filter((o) => tagOf(o) === tag);
    const alike = peers.every((o) => o.z.length === l.z.length && sameValues(o.values, l.values));
    if (alike) {
      done.add(tag);
      out.push({ ...l, name: setCount > 1 ? tag.replace("nuclear", "SLD") : tag, index: null, heavy: true });
    } else if (l.setId === chosen) out.push({ ...l, index: null, heavy: true });
    else out.push({ ...l, heavy: false, muted: true });
  }
  return out;
}

/** The SLD plot: nuclear on the left axis, magnetic on the right. */
export function sldPanel(input: WsPlotInput, view: SldView = { unit: "sld" }): (PanelSpec & { y2Title?: string; y2Range?: [number, number] }) | null {
  const sets = dataSetsOf(input.curves.length ? input.curves : []);
  const lines = linesOf(input, view, sets.length ? sets : dataSetsOf(input.sld.map((p) => ({ set: p.set, label: p.set, spin: p.spin }))));
  if (!lines.length) return null;
  const z = onUnion([...lines.map((l) => l.z), ...lines.flatMap((l) => (l.band ? [l.band.z] : []))]);
  const series: PlotSeriesSpec[] = [];
  const cols: Col[] = [];
  const looks: SeriesLook[] = [];
  const bands: BandSpec[] = [];
  for (const l of lines) {
    const index = l.index ?? 0;
    if (l.band) {
      const at = (col: (number | null)[]) => onUnionOf(z.x, l.band!.z, col);
      const before = series.length;
      addBand(series, cols, looks, bands, index, { lo95: at(l.band.p.lo95), hi95: at(l.band.p.hi95), lo68: at(l.band.p.lo68), hi68: at(l.band.p.hi68) });
      for (let k = before; k < series.length; k++) series[k] = { ...series[k], axis: l.axis };
    }
    series.push({ label: `SLD ${l.name}`, unit: l.axis ? MAG_UNIT_LABEL[view.unit] : "10⁻⁶ Å⁻²", kind: "line", axis: l.axis });
    cols.push(onUnionOf(z.x, l.z, l.values));
    looks.push({ index, ink: l.index === null, ...(l.muted ? { muted: true } : {}), width: l.heavy ? 2.6 : 1.2, ...(l.muted ? { dashArray: [2, 3] } : l.dash ? { dashArray: [6, 4] } : {}) });
  }
  const magnetic = lines.some((l) => l.axis === 1);
  // A polarised model with no magnetism at all: the axis is kept (the lines are there, on zero) with a small honest range,
  // 0 to 1 in 10^-6 A^-2 or its equivalent in the chosen unit, not an auto range that makes zero look like a signal.
  const flat = lines.filter((l) => l.axis === 1).every((l) => l.values.every((v) => v == null || Math.abs(v) < 1e-18 * perAngstromSq(view.unit) + 1e-12));
  const one = 1e-6 * perAngstromSq(view.unit);
  return {
    payload: { data: [z.x, ...cols], series, xLabel: "Distance from substrate", xUnit: "Å", yTitle: "SLD (10⁻⁶ Å⁻²)" },
    looks,
    bands,
    ...(magnetic ? { y2Title: `Magnetic SLD (${MAG_UNIT_LABEL[view.unit]})` } : {}),
    ...(magnetic && flat ? { y2Range: [-0.1 * one, one] as [number, number] } : {}),
  };
}

/** More lines than this and the header is a short key of the line styles instead of one chip per line (the data sets are
 *  keyed, in the same colours, above the R(Q) plot). */
export const MAX_LINE_CHIPS = 4;

/** The SLD header: one chip per line, or for many data sets a key of what the line styles mean. */
export function sldChips(input: WsPlotInput, view: SldView = { unit: "sld" }): HeaderChip[] {
  const sets = dataSetsOf(input.curves.length ? input.curves : input.sld.map((p) => ({ set: p.set, label: p.set, spin: p.spin })));
  const lines = linesOf(input, view, sets);
  if (lines.length > MAX_LINE_CHIPS) {
    const nuclear = lines.filter((l) => l.axis === 0 && l.index === null);
    const chosen = lines.find((l) => l.axis === 1 && l.heavy);
    const key: HeaderChip[] = nuclear.map((l) => ({ key: l.key, index: 0, name: l.name, exponent: null, text: l.name, ink: true, ...(l.dash ? { dash: true } : {}) }));
    if (lines.some((l) => l.axis === 1)) {
      key.push({ key: "mag-chosen", index: chosen?.index ?? 0, name: "magnetic, chosen data set", exponent: null, text: "magnetic, chosen data set" });
      key.push({ key: "mag-others", index: 0, name: "magnetic, other data sets", exponent: null, text: "magnetic, other data sets", dash: true, ink: true });
    }
    const rest = lines.filter((l) => l.axis === 0 && l.index !== null);
    return [...key, ...rest.map((l) => ({ key: l.key, index: l.index ?? 0, name: l.name, exponent: null, text: l.name, ...(l.dash || l.muted ? { dash: true } : {}), ...(l.muted ? { muted: true, dotted: true } : {}) }))];
  }
  return lines.map((l) => ({ key: l.key, index: l.index ?? 0, name: l.name, exponent: null, text: l.name, ...(l.dash || l.muted ? { dash: true } : {}), ...(l.muted ? { muted: true, dotted: true } : {}), ...(l.index === null ? { ink: true } : {}) }));
}

/** The names the older code used for a profile: kept for the DREAM and export code that still names a spin profile. */
export function sldName(input: WsPlotInput, p: WsSldProfile): string {
  const sets = dataSetsOf(input.curves);
  const ds = sets.find((s) => s.set === p.set);
  const spin = p.spin ? (p.spin.length === 1 ? p.spin.repeat(2) : p.spin) : "";
  return [sets.length > 1 && ds ? ds.name : "", spin, p.stack ?? ""].filter(Boolean).join(" ") || p.set;
}

/** The colour position of a profile: its data set's. */
export function sldColourIndex(input: WsPlotInput, i: number): number {
  const ds = dataSetsOf(input.curves).find((s) => s.set === input.sld[i].set);
  return ds ? setColourIndex(ds) : i;
}
