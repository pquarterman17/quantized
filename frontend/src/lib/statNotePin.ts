// The rule that keeps a note or a shape on the category slot it was written for (a statistics plot's category axis).
//
// An object of a categorical plot is placed in slot units (the slot k stands at x = k). It also records `look.pin` =
// `<k>|<slot key>`: the place of its first point and the key of the slot there. It is drawn shifted by how far that slot has moved
// (`now - k`), so hiding a level, a new grouping or a reordering carries it with its category; when the slot is no longer on the axis
// the object is NOT drawn, never over another category. An object with no pin that is not the page's own (a line plot's note) is not
// drawn on a categorical axis either. A numeric axis (histogram, Q-Q, CDF) has no slots: every object stands at its data units.
import type { Annotation, Shape } from "./types";

/** The id prefixes of the notes and shapes an Origin page apply creates (`originDataMarks.FIGURE_NOTE_PREFIX` / `FIGURE_MARK_PREFIX`, pinned equal by
 *  `statNotes.test.ts`): copied, not imported, so that this lazy chunk does not turn that module into a shared chunk of its own (the eager preload map). */
export const FIGURE_NOTE_ID = "figann-";
export const FIGURE_MARK_ID = "figmark-";

type Obj = Pick<Annotation | Shape, "id" | "anchor"> & { look?: { pin?: string } };

/** `<k>|<key>` as `{ at, key }`, or null for anything else. */
export function readPin(look: { pin?: string } | undefined): { at: number; key: string } | null {
  const m = /^(\d+)\|(.+)$/.exec(look?.pin ?? "");
  return m ? { at: Number(m[1]), key: m[2]! } : null;
}

/** The pin of an object whose first point is at slot units `x` on an axis of `keys`. */
export function pinAt(x: number, keys: readonly string[], xs?: readonly number[]): string {
  // boxes at their own places (a gap between groups): the nearest box
  const near = xs ? xs.reduce((best, v, i) => (Math.abs(v - x) < Math.abs((xs[best] ?? Infinity) - x) ? i : best), 0) + 1 : Math.round(x);
  const at = Math.min(keys.length, Math.max(1, near));
  return `${at}|${keys[at - 1]}`;
}

/** How far the object's slot has moved along `keys`: a number of slots, or null when its slot is gone (or it has no pin). */
export function pinShift(o: Obj, keys: readonly string[], xs?: readonly number[]): number | null {
  const pin = readPin(o.look);
  if (!pin) return null;
  if (pin.at === 0) {
    // `0|-`: written outside the axis (a panel letter): fixed in axis units, on no slot. `0|mid:<n>`: centred on an axis of n slots (a typed
    // axis title): it stays at the middle when a level is hidden or added, half the change in slots.
    const mid = /^mid:(\d+)$/.exec(pin.key);
    return mid ? (keys.length - Number(mid[1])) / 2 : 0;
  }
  const now = keys.indexOf(pin.key);
  return now < 0 ? null : (xs?.[now] ?? now + 1) - pin.at;
}

/** The objects as drawn on `keys` (a numeric axis: null, all of them as they are): shifted, the unplaceable left out and counted. Page-anchored
 *  objects never depend on the axis. */
export function placeOnAxis<T extends Annotation | Shape>(objs: readonly T[], keys: readonly string[] | null, shift: (o: T, by: number) => T, xs?: readonly number[]): { drawn: T[]; hidden: number } {
  if (!keys) return { drawn: [...objs], hidden: 0 };
  const drawn: T[] = [];
  let hidden = 0;
  for (const o of objs) {
    if (o.anchor === "page") { drawn.push(o); continue; }
    const by = pinShift(o, keys, xs);
    if (by === null) hidden++;
    else drawn.push(by === 0 ? o : shift(o, by));
  }
  return { drawn, hidden };
}

export const shiftNote = (a: Annotation, by: number): Annotation => ({ ...a, x: a.x + by });
export const shiftShape = (s: Shape, by: number): Shape => ({
  ...s, x1: s.x1 + by, x2: s.x2 + by, ...(s.x3 !== undefined ? { x3: s.x3 + by } : {}),
  ...(s.pts ? { pts: s.pts.map(([x, y]): [number, number] => [x + by, y]) } : {}), // a path's points move with it
});

/** A note's data<->page conversion with the data side in STORED units: the drawn place less how far the note's slot has moved. */
export const noteConvRaw = <C extends { toData: { x: number; y: number } }>(c: C, by: number): C => (by ? { ...c, toData: { ...c.toData, x: c.toData.x - by } } : c);

/** A shape's conversion, likewise (its points too). */
export const shapeConvRaw = <C extends { toData: { x1: number; x2: number; pts?: [number, number][] } }>(c: C, by: number): C =>
  by ? { ...c, toData: { ...c.toData, x1: c.toData.x1 - by, x2: c.toData.x2 - by, ...(c.toData.pts ? { pts: c.toData.pts.map(([x, y]): [number, number] => [x - by, y]) } : {}) } } : c;

/** The raw (stored) x of an object that is drawn `by` slots away from where it was pinned. */
export const unshiftAll = <T extends Partial<Record<"x1" | "x2" | "x3", number>> & { pts?: [number, number][] }>(patch: T, by: number): T => {
  const out: Record<string, unknown> = { ...patch };
  for (const k of ["x1", "x2", "x3"]) if (typeof out[k] === "number") out[k] = (out[k] as number) - by;
  if (patch.pts) out.pts = patch.pts.map(([x, y]) => [x - by, y]);
  return out as T;
};

/** The x map of a page panel's objects written on the layer's own x axis (`from`: its decoded range, e.g. 0.5 to 1.5 for three violins grouped within
 *  one category) onto the statistics axis (`to`: 0.5 to N + 0.5, the slots): a position is the same FRACTION of the plot's width on both. Null where
 *  the ranges are equal or `from` is not a usable range: the objects stay as they are. */
export function statAxisMap(from: readonly [number, number] | undefined, to: readonly [number, number]): ((x: number) => number) | null {
  if (!from || ![...from, ...to].every(Number.isFinite) || !(from[1] > from[0])) return null;
  if (Math.abs(from[0] - to[0]) < 1e-6 && Math.abs(from[1] - to[1]) < 1e-6) return null;
  return (x) => to[0] + ((x - from[0]) / (from[1] - from[0])) * (to[1] - to[0]);
}

export const noteOnAxis = (a: Annotation, at: (x: number) => number): Annotation => ({ ...a, x: at(a.x) });
export const shapeOnAxis = (s: Shape, at: (x: number) => number): Shape => ({
  ...s, x1: at(s.x1), x2: at(s.x2), ...(s.x3 !== undefined ? { x3: at(s.x3) } : {}),
  ...(s.pts ? { pts: s.pts.map(([x, y]): [number, number] => [at(x), y]) } : {}),
});
