import { EXTENSION } from "./nameTail";
// Data sets and their cross sections. Pure: no React, no store.
//
// A DATA SET is the cross sections of one measurement (one field, temperature or instrument): up to four of ++, --, +- and -+.
// Two things are decided here and used by every plot, chip, export and report:
//   1. which measured curves belong to one data set (`groupDataSets`; the Data tab reuses it, with the user's own
//      grouping on top), and
//   2. how a cross section looks inside its data set's colour (`crossLook`): ++ filled points on a solid line, -- open points on
//      a thinner line, +- a filled triangle on a dashed line, -+ an open inverted triangle on a dotted line. The shapes and
//      the dashes differ, so the four are told apart in black and white too.

export type Spin = "+" | "-" | "+-" | "-+" | null;

/** "++" for a non-flip channel stored as one sign, "--", "+-", "-+"; "" for an unpolarised curve. */
export function spinName(spin: Spin): string {
  return spin ? (spin.length === 1 ? spin.repeat(2) : spin) : "";
}

export type CrossShape = "circle" | "triangle" | "downtriangle";

export interface CrossLook {
  shape: CrossShape;
  /** Open points (no fill) rather than filled ones. */
  hollow: boolean;
  /** Line width in px. */
  width: number;
  /** Canvas dash pattern (empty: solid). */
  dash: number[];
  /** One character that stands for the mark in text (a chip), filled or open like the point. */
  glyph: string;
}

const LOOKS: Record<string, CrossLook> = {
  "++": { shape: "circle", hollow: false, width: 2, dash: [], glyph: "●" },
  "--": { shape: "circle", hollow: true, width: 1.2, dash: [], glyph: "○" },
  "+-": { shape: "triangle", hollow: false, width: 1.6, dash: [7, 3], glyph: "▲" },
  "-+": { shape: "downtriangle", hollow: true, width: 1.6, dash: [2, 3], glyph: "▽" },
};

/** How a cross section is drawn; an unpolarised curve looks like ++. */
export function crossLook(spin: Spin): CrossLook {
  return LOOKS[spinName(spin) || "++"];
}

// ── grouping ────────────────────────────────────────────────────────────────

/** What the grouping needs to know of one measured curve. */
export interface CrossSectionEntry {
  /** Stable id of the curve (a channel). */
  id: string;
  /** The file it came from, by its library id (one file with several spin columns is one data set). */
  fileId: string;
  /** The file's name, for refl1d's .datA to .datD naming. */
  fileName: string;
  /** The sample id ("S1"..) it is fitted against; absent is the primary. */
  sample?: string;
}

export interface DataSetGroup {
  /** Stable key: a file id, a stem with its sample, or a key the user gave. */
  key: string;
  /** What the group is called until the user renames it. */
  name: string;
  members: string[];
}

/** refl1d writes one file per cross section: `name.refl.datA` ... `.datD` (or `.A`..`.D`); the stem names the measurement. */
const REFL1D_PART = /^(.*?)(?:\.refl)?\.(?:dat)?([A-D])$/i;

/** "film.refl.datA" gives { stem: "film", letter: "A" }; a name that is not one of the four gives null. */
export function refl1dPart(fileName: string): { stem: string; letter: string } | null {
  const m = REFL1D_PART.exec(fileName.trim());
  return m && m[1] ? { stem: m[1], letter: m[2].toUpperCase() } : null;
}

/** "film.refl.datA" gives "film"; a name that is not one of the four gives null. */
export function refl1dStem(fileName: string): string | null {
  const m = REFL1D_PART.exec(fileName.trim());
  return m && m[1] ? m[1] : null;
}

/** Group measured curves into data sets, in the order the first member appears.
 *  Rule: curves of ONE file are one data set (a PNR file with several spin columns); the files of one refl1d stem with the same
 *  sample id (.datA to .datD) are one data set; anything else is a data set of its own. `userGroups` maps a curve id to a key of
 *  the user's choosing and wins over both rules (a wrong grouping changed by hand). */
export function groupDataSets(entries: readonly CrossSectionEntry[], userGroups: Readonly<Record<string, string>> = {}): DataSetGroup[] {
  const out = new Map<string, DataSetGroup>();
  for (const e of entries) {
    const stem = refl1dStem(e.fileName);
    const key = userGroups[e.id] ?? (stem ? `stem:${stem}|${e.sample ?? "S1"}` : `file:${e.fileId}`);
    const name = userGroups[e.id] ?? stem ?? e.fileName.replace(EXTENSION, "");
    const have = out.get(key);
    if (have) have.members.push(e.id);
    else out.set(key, { key, name, members: [e.id] });
  }
  return [...out.values()];
}

// ── the data sets of a plot ─────────────────────────────────────────────────
//
// On the wire a curve names the sample ("set") it was fitted against, and the curves of one sample are the cross sections of
// one data set. Offsets, colours and chips belong to the data set, never to the curve: cross sections of one data set are
// never offset from each other.

/** The palette position (colour) of data set `k`; the same one its chip shows. */
export function paletteIndex(k: number): number {
  return k % 8;
}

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

/** The palette position of a data set: one colour for all its cross sections, and the same colour whatever else is switched off
 *  (it follows the sample's number on the wire, not its place among the data sets that happen to be drawn). */
export function setColourIndex(set: WsDataSet): number {
  const k = /^S([1-9])$/.exec(set.set);
  return paletteIndex(k ? Number(k[1]) - 1 : set.index);
}

/** The marks of a data set's cross sections, for a chip or a key. */
export function setMarks(curves: readonly SetCurve[], set: WsDataSet): { spin: string; glyph: string; look: CrossLook }[] {
  return set.curves
    .map((i) => curves[i].spin)
    .filter((s, k, all) => all.indexOf(s) === k)
    .map((s) => ({ spin: spinName(s), glyph: crossLook(s).glyph, look: crossLook(s) }));
}
