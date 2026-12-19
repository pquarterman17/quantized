// A worksheet column dropped on a graph that is really an ERROR column (designated Y-error, committed as a role, or named
// like "sy" / "σy" / "err") belongs on the curve it describes as that curve's error bars, not on the plot as a curve of its
// own. Pure: which sibling Y a dropped column describes, and whether that is safe to act on (store/columnErrorDrop.ts acts).
//
// Fail closed: a pairing is bound only when exactly one candidate Y is plotted in the target and, for a pairing that rests on
// names alone, the choice is not a bare position guess among several plotted curves. Anything else adds the column as a curve
// and says why.

import { defaultErrKeys } from "./errorbars";
import { inferErrorBindings, type ErrorBinding } from "./errorRoles";
import { flatNorm } from "./errorLabelCandidates";
import type { Dataset } from "./types";

/** What dropping column `channel` of `src` means. `bind`: the one Y it is the error bars of. */
export type ErrorDrop =
  | { kind: "curve" } // not an error column: an ordinary curve
  | { kind: "bind"; target: number }
  | { kind: "curve"; why: string }; // an error column that cannot be bound here: added as a curve, with the reason

/** The roles a bind starts from: the sheet's own answer, else what its names say (so one new binding never drops the others). */
export function rolesToEdit(src: Pick<Dataset, "data" | "errorRoles">): ErrorBinding[] {
  return src.errorRoles ? [...src.errorRoles] : inferErrorBindings(src.data);
}

/** The Ys column `channel` is a symmetric Y error of: its committed roles and designations (proven), else its name's pairing. */
function candidates(src: Dataset, channel: number): { targets: number[]; proven: boolean } {
  const stored = (src.errorRoles ?? []).filter((b) => b.channel === channel && b.axis === "y" && b.side === "both" && b.target >= 0).map((b) => b.target);
  const designated = Object.entries(defaultErrKeys(src.data, src.columnDesignations)).filter(([, e]) => e === channel).map(([k]) => Number(k));
  const proven = [...new Set([...stored, ...designated])];
  if (proven.length > 0) return { targets: proven, proven: true };
  if (src.errorRoles) return { targets: [], proven: false }; // the sheet's answer is "not an error column"
  const named = inferErrorBindings(src.data).filter((b) => b.channel === channel && b.axis === "y" && b.side === "both" && b.target >= 0);
  return { targets: [...new Set(named.map((b) => b.target))], proven: false };
}

const label = (src: Dataset, c: number): string => src.data.labels[c] ?? `col ${c + 1}`;

/** Decide what dropping `channel` of `src` onto a graph that plots `plotted` (the source columns drawn there as curves) does. */
export function errorDropFor(src: Dataset, channel: number, plotted: ReadonlySet<number>): ErrorDrop {
  const { targets, proven } = candidates(src, channel);
  if (targets.length === 0) return { kind: "curve" };
  const here = targets.filter((t) => plotted.has(t) && t !== channel);
  const name = label(src, channel);
  if (here.length === 0) return { kind: "curve", why: `${name} describes ${targets.map((t) => label(src, t)).join(" / ")}, which is not plotted here` };
  if (here.length > 1) return { kind: "curve", why: `${name} could be error bars of ${here.map((t) => label(src, t)).join(" or ")}` };
  const target = here[0];
  if (!proven) {
    // A pairing by position alone (no name relation) among several plotted curves is a guess.
    const related = flatNorm(name).includes(flatNorm(label(src, target)));
    const others = [...plotted].filter((c) => c !== channel && candidates(src, c).targets.length === 0);
    if (!related && others.length > 1) return { kind: "curve", why: `${name} could be error bars of ${others.map((c) => label(src, c)).join(" or ")}` };
  }
  return { kind: "bind", target };
}
