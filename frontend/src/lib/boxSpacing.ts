// Where the boxes stand when the user sets the gap between groups (and the pitch inside a group): x in 1-based slot units, as
// `lib/statGroupPositions` (the page's own pitch), plus the SPAN of the axis. The axis runs from 0.5 to 0.5 + span; with no gap set
// the span is the number of slots and nothing here is used.
//
// A GROUP is a run of neighbouring slots with the same id: the comment of an Origin page that groups by Comments (`AxisSlot.run`), or the
// outer level of a nested axis. A group of m boxes is a block `(m - 1) * pitch + w` wide, `w` being the widest box (slot units); blocks
// are `gap` apart, edge to edge, and half a gap is left at each end of the axis. With `gap = 1 - w` and a pitch of 1, boxes stand
// where the even layout puts them. The export twin has no copy: the client posts `x_positions` and `x_span`
// (`tests/fixtures/wire/box_spacing.json`).

export interface Layout {
  xs: number[];
  span: number;
}

/** The box x of every slot and the axis span, or null when there is nothing to lay out. `ids`: the group id of each slot ("" = a group of
 *  its own); `w`: the widest box in slot units; `gap`, `pitch` in slot units. */
export function layoutBoxes(ids: readonly string[], w: number, gap: number, pitch: number): Layout | null {
  if (!ids.length || !(w > 0) || !(gap >= 0) || !(pitch > 0)) return null;
  const xs: number[] = [];
  let cursor = 0.5 + gap / 2;
  let i = 0;
  while (i < ids.length) {
    let k = i;
    while (k + 1 < ids.length && ids[i] !== "" && ids[k + 1] === ids[i]) k++;
    const m = k - i + 1;
    const block = (m - 1) * pitch + w;
    const middle = cursor + block / 2;
    for (let j = 0; j < m; j++) xs.push(round(middle + (j - (m - 1) / 2) * pitch));
    cursor += block + gap;
    i = k + 1;
  }
  return { xs, span: round(cursor - 0.5 - gap / 2) };
}

const round = (v: number): number => Math.round(v * 1e9) / 1e9;
