// Which plotted curves are ONE measurement, so a waterfall or a stack never offsets them from each other. The cross sections of one neutron
// reflectometry measurement (++, --, +-, -+) are told apart by their markers, not by height; only a different measurement (another field,
// temperature, sample) is lifted. Every producer asks here, so the screen, the export, the Stack curves dialog and the Waterfall workshop
// cannot disagree: `channelSlots` for the curves of a plot, `assignSlots` for anything else that can name a measurement.
//
// Two curves share a slot only when BOTH are declared cross sections and they are the same measurement: the same source dataset and the same
// column label once the spin is taken off ("5 T R++" and "5 T R--", never "1 T R++"), or the same refl1d stem (film.refl.datA to .datD, from
// different datasets). A curve that is not a declared cross section keeps a slot of its own: an ordinary waterfall is exactly as it was.
// Pure; its source facts are read from the data (`metadata.curve_sources`, written by lib/linkedCurves.ts), never parsed from a legend.

import { fromLabel, declaredSpin } from "./declaredSpin";
import { refl1dPart } from "./reflDataSets";
import type { DataStruct } from "./types";

/** What one curve of a combined graph really is (lib/linkedCurves.ts `sourceOf`). */
export interface CurveSource {
  src: string; // the source dataset's id: two files with one name in two folders stay apart
  name: string;
  label: string; // the source's own column label, not the graph's legend text
  pol?: string; // the source's declared polarization
}

/** `key`: curves with one key may share a slot (null: never); `role`: what the curve is in the measurement, a slot holds each role once. */
export interface SlotItem {
  key: string | null;
  role: string;
}

/** The slot of every item: 0, 1, 2 ... in order of first appearance, items of one measurement sharing one. */
export function assignSlots(items: readonly SlotItem[]): number[] {
  const roles: Set<string>[] = [];
  const open = new Map<string, number[]>();
  return items.map(({ key, role }) => {
    let slot = key === null ? undefined : open.get(key)?.find((s) => !roles[s].has(role));
    if (slot === undefined) {
      slot = roles.push(new Set()) - 1;
      if (key !== null) open.set(key, [...(open.get(key) ?? []), slot]);
    }
    roles[slot].add(role);
    return slot;
  });
}

const THEORY = /\s+(fit|theory|model|calc|calculated|simulated|simulation|sim)$/i;
const SIGNS = /\s*(\+\+|--|\+-|-\+)$/;
const LETTERS = /(^|[^a-z])r?(pp|po|mm|mo|pm|mp)$/i;

function itemOf(c: CurveSource): SlotItem {
  const part = refl1dPart(c.name);
  const theory = THEORY.exec(c.label)?.[1].toLowerCase() ?? "";
  const bare = c.label.replace(THEORY, "").trim();
  const spin = declaredSpin(c.pol ? { polarization: c.pol } : undefined, bare);
  if (spin === null && !part) return { key: null, role: "" };
  const base = (fromLabel(bare) ? bare.replace(SIGNS, "").replace(LETTERS, "$1") : bare).trim();
  return part ? { key: `stem:${part.stem}|${base}`, role: part.letter + theory } : { key: `file:${c.src}|${base}`, role: `${spin}${theory}` };
}

/** The slot of each of `channels` (columns of `data`), in that order: the curves a waterfall or a stack offsets as one. */
export function channelSlots(data: DataStruct, channels: readonly number[]): number[] {
  const meta = data.metadata;
  const srcs: unknown = meta?.curve_sources;
  const pol = typeof meta?.polarization === "string" ? meta.polarization : undefined;
  return assignSlots(
    channels.map((c) => {
      const s = Array.isArray(srcs) ? (srcs[c] as CurveSource | null | undefined) : undefined;
      return s === null ? { key: null, role: "" } : itemOf(s ?? { src: "", name: "", label: data.labels[c] ?? "", pol });
    }),
  );
}

/** The slot of each named dataset (the Waterfall workshop stacks whole datasets): the files of one refl1d stem, film.refl.datA to .datD, are one
 *  measurement; any other name is a measurement of its own. */
export function nameSlots(names: readonly string[]): number[] {
  return assignSlots(
    names.map((n) => {
      const part = refl1dPart(n);
      return part ? { key: `stem:${part.stem}`, role: part.letter } : { key: null, role: "" };
    }),
  );
}
