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

/** refl1d's name for a cross section, only where the name or the file says it is one: `.datA` to `.datD`, a `.refl` name, or a declared
 *  polarization. A bare `run.A` / `run.B` (XRD, M(H)) is an ordinary pair of files. */
function crossSectionName(name: string, polarized: boolean): ReturnType<typeof refl1dPart> {
  const part = refl1dPart(name);
  return part && (polarized || /\.dat[A-D]$/i.test(name.trim()) || /\.refl\b/i.test(name)) ? part : null;
}

function itemOf(c: CurveSource): SlotItem {
  const part = crossSectionName(c.name, c.pol !== undefined);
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

/** The slot of each dataset (the Waterfall workshop stacks whole datasets): the files of one refl1d stem, film.refl.datA to .datD, are one
 *  measurement; any other name is a measurement of its own. `pol`: the dataset's declared polarization, when it has one. */
export function nameSlots(sets: readonly { name: string; pol?: string }[]): number[] {
  return assignSlots(
    sets.map((d) => {
      const part = crossSectionName(d.name, d.pol !== undefined);
      return part ? { key: `stem:${part.stem}`, role: part.letter } : { key: null, role: "" };
    }),
  );
}

/** What the waterfall command tells the user when everything plotted is one measurement, else null (the message lives here, in the lazy chunk). */
export function oneMeasurementNote(data: DataStruct, channels: readonly number[]): string | null {
  return channelSlots(data, channels).some(Boolean) ? null : "A waterfall stacks 2 or more measurements: these curves are all cross sections of one, so there is nothing to offset.";
}
