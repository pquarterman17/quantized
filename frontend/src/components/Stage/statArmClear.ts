// An Origin significance bracket's arms stop clear of the whisker cap they point at. Origin writes an arm's end in data units, and on its
// own page the arm stops at the cap or a hair over it; in ours the same data distance is fewer pixels than the cap line is thick, so the arm
// touches the cap (a letter over a bar gets the same gap, `statNoteClearCap.CAP_GAP_PT`). The rule, in value units with the gap a share of the
// drawn value axis: an arm that hangs from a bar ABOVE its box and ends within the gap of the box's top (cap or highest outlier) is
// shortened to stop one gap over it; an arm that rises from a bar BELOW its box is shortened the same way under the bottom. Any other arm
// stays. The brackets are cleared where they are RESOLVED (`bracketsOf`), so the painter and the export's wire read one set.
import type { PageBracket } from "../../lib/statPageMarks";

/** The gap over a cap, as a share of the drawn value axis (about three points on a plot two and a half inches tall). */
export const ARM_GAP_SHARE = 0.02;

/** The end of an arm from `bar`, kept clear of a box spanning `bottom` to `top`; `gap` in the same unit. */
export function clearArmEnd(end: number, bar: number, top: number, bottom: number, gap: number): number {
  if (!(gap > 0) || ![end, bar, top, bottom].every(Number.isFinite)) return end;
  if (bar > end) return end >= top - gap && end < top + gap && bar > top + gap ? top + gap : end; // hangs from a bar over the box
  if (bar < end) return end <= bottom + gap && end > bottom - gap && bar < bottom - gap ? bottom - gap : end; // rises from a bar under it
  return end;
}

interface BoxEnds {
  whislo: number;
  whishi: number;
  fliers?: readonly number[];
}

/** `brackets` with each arm cleared of the box it stands on (`boxes[k - 1]` stands at x = k; an arm not on a box stays). */
export function clearBracketArms(brackets: readonly PageBracket[], boxes: readonly BoxEnds[], domain: readonly [number, number] | null): PageBracket[] {
  if (!domain || !(domain[1] > domain[0])) return [...brackets];
  const gap = (domain[1] - domain[0]) * ARM_GAP_SHARE;
  const arm = (x: number, end: number, bar: number): number => {
    const b = boxes[Math.round(x) - 1];
    if (!b || Math.abs(x - Math.round(x)) > 0.25) return end;
    return clearArmEnd(end, bar, Math.max(b.whishi, ...(b.fliers ?? [])), Math.min(b.whislo, ...(b.fliers ?? [])), gap);
  };
  return brackets.map((b) => ({ ...b, y1: arm(b.x1, b.y1, b.bar), y2: arm(b.x2, b.y2, b.bar) }));
}
