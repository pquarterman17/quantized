// Reflectometry workspace: the data sets of a plot. Pure: no React, no store.
//
// A data set is the cross sections of one measurement. On the wire a curve names the sample ("set") it was fitted against, and
// the curves of one sample are the cross sections of one data set (lib/reflDataSets.ts decides how files come to share a
// sample). Offsets, colours and chips belong to the data set, never to the curve: cross sections of one data set are never
// offset from each other.

import { crossLook, spinName, type CrossLook, type Spin } from "../../../lib/reflDataSets";
import { paletteIndex } from "./reflWsPlotKit";

/** What a data set needs to know of one curve. */
export interface SetCurve {
  set: string;
  label: string;
  spin: Spin;
}

export interface WsDataSet {
  /** Position among the data sets: its colour and its decade (x10^-index). */
  index: number;
  /** The sample id on the wire ("S1"). */
  set: string;
  /** Indices of its curves, in the order the response lists them. */
  curves: number[];
  /** What the user sees: the data set's own name, without the cross section. */
  name: string;
}

/** "film.refl · R (++)" gives "film.refl": the measurement, not the cross section or the column. */
export function measurementName(label: string): string {
  const noSpin = label.replace(/\s*\((?:[+-]{1,2}|channel \d+)\)\s*$/, "");
  const at = noSpin.indexOf(" · ");
  const name = (at > 0 ? noSpin.slice(0, at) : noSpin).trim();
  // A label that is only the cross section says nothing about the measurement.
  return /^[+-]{1,2}$/.test(name) ? "" : name || label;
}

/** The data sets of a list of curves, in the order their first curve appears. */
export function dataSetsOf(curves: readonly SetCurve[]): WsDataSet[] {
  const by = new Map<string, number[]>();
  curves.forEach((c, i) => by.set(c.set, [...(by.get(c.set) ?? []), i]));
  const sets = [...by.entries()].map(([set, members], index) => ({ index, set, curves: members, name: measurementName(curves[members[0]].label) || set }));
  // Two data sets of one name are told apart by their sample id.
  const dup = new Set(sets.filter((s, i) => sets.findIndex((o) => o.name === s.name) !== i).map((s) => s.name));
  // Two data sets of one name (one file fitted as several) are told apart by their number, and the file's name is dropped.
  return sets.map((s) => (dup.has(s.name) ? { ...s, name: `Data set ${s.index + 1}` } : s));
}

/** The data set of curve `i`. */
export function setOfCurve(sets: readonly WsDataSet[], i: number): WsDataSet {
  return sets.find((s) => s.curves.includes(i)) ?? sets[0];
}

/** The palette position of a data set: one colour for all its cross sections. */
export const setColourIndex = (set: WsDataSet): number => paletteIndex(set.index);

/** The marks of a data set's cross sections, for a chip or a key. */
export function setMarks(curves: readonly SetCurve[], set: WsDataSet): { spin: string; glyph: string; look: CrossLook }[] {
  return set.curves
    .map((i) => curves[i].spin)
    .filter((s, k, all) => all.indexOf(s) === k)
    .map((s) => ({ spin: spinName(s), glyph: crossLook(s).glyph, look: crossLook(s) }));
}
