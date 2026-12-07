// Where the boxes of an Origin box page that groups by Comments stand (F-428). Inside a group of m boxes whose middle is c, box j sits at
// `c + (j - (m - 1) / 2) * pitch`: the pitch is 0.8 of a slot, proven by the page's bracket ends for groups of two, three and four
// (`opju_stat_brackets.group_pitch_proof`; only a page with that proof carries `Dist2Extra.groupPitch`). A group is a run of equal comments
// on the DRAWN axis, so a dropped, reversed or empty column re-forms the groups; the axis range stays `0.5 .. N + 0.5`. x is in 1-based slot
// units (box k of N evenly spaced slots stands at x = k), the screen's slot centre is `(x - 0.5) / N` and the export draws the same x.
// The export twin has no copy of this rule: the client posts the positions (`x_positions`), pinned by `tests/fixtures/wire/stat_box_positions.json`.

import type { AxisSlot } from "./groupAxis";

/** The x of every box, given the group text of each slot ("" = no text: no claim, `null`). */
export function groupPositions(texts: readonly string[], pitch: number): number[] | null {
  if (!texts.length || !(pitch > 0) || texts.some((t) => t === "")) return null;
  const out: number[] = [];
  let i = 0;
  while (i < texts.length) {
    let k = i;
    while (k + 1 < texts.length && texts[k + 1] === texts[i]) k++;
    const m = k - i + 1;
    const middle = (i + k) / 2 + 1;
    for (let j = 0; j < m; j++) out.push(middle + (j - (m - 1) / 2) * pitch);
    i = k + 1;
  }
  return out;
}

/** The slots with their positions stamped on (`AxisSlot.x`), or the slots as they are when there is no claim. */
export function withPositions<S extends AxisSlot>(slots: readonly S[], xs: readonly number[] | null): S[] {
  return xs && xs.length === slots.length ? slots.map((s, i) => ({ ...s, x: xs[i] })) : [...slots];
}

/** The export request's `x_positions` for a draw's axis: present only when every slot carries one (an Origin page with the proven pitch). */
export function positionsWire(slots: readonly { x?: number }[] | null | undefined): { x_positions?: number[] } {
  return slots && slots.length && slots.every((s) => typeof s.x === "number") ? { x_positions: slots.map((s) => s.x as number) } : {};
}
