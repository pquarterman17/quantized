// Where the labels of vertical reference lines stand when the user gave them no place: beside their line at the top of the
// plot, right of it, or left of it where the frame or a neighbour's line is in the way on the right only, and one row lower when the place is taken. The export's
// twin is `calc/figure_refline_labels.py`; `tests/fixtures/wire/refline_label_rows.json` pins both.

/** The label boxes (canvas px) a plot drew last, so that an automatic legend keeps off them (lib/legendAutoPlace). */
export const refLabelBoxes = new WeakMap<object, { left: number; top: number; width: number; height: number }[]>();

export interface RefLabelPlace { left: number; row: number }

/** The first `[side, row]` that is `free`, in the order every reference-line label tries: the first row on each side in turn (the preferred
 *  side first), then the next row, and so on; `null` when none is. Vertical labels try both sides of their line in rows down from the top
 *  (`refLabelRows`), horizontal ones both ends of the plot, above and then below their line (`flatLabelPlace`). The export's twin is
 *  `first_free` (`calc/figure_refline_labels.py`). */
export function firstFree<S, R>(sides: readonly S[], rows: readonly R[], free: (side: S, row: R) => boolean): [S, R] | null {
  for (const r of rows) for (const a of sides) if (free(a, r)) return [a, r];
  return null;
}

/** A horizontal line's label with no place of its own: `[label_pos, label_side]`, the first place in `firstFree` order (the plot's start,
 *  then its end; above the line, then below) that is not `blocked`, else the start, above. The export's twin is `flat_place`
 *  (`calc/figure_refline_flat.py`); `tests/fixtures/wire/refline_flat_labels.json` pins both. */
export function flatLabelPlace(blocked: (pos: "s" | "e", side: "a" | "b") => boolean): ["s" | "e", "a" | "b"] {
  return firstFree(["s", "e"] as const, ["a", "b"] as const, (p, sd) => !blocked(p, sd)) ?? ["s", "a"];
}

/** Rows of top labels tried before a label stays on the data (the export's `MAX_ROWS`). */
export const MAX_REF_ROWS = 4;

/** `lines`: each label's line (px) and text width, in drawing order; `frame`: the plot's left and right edge; `gap` px off the line.
 *  `hits(index, left, row)`: whether that place lies on data. The label then tries the other side of its line in the same row, then the
 *  next row on the preferred side, the next row on the other side, and so on; with no free place it stays where it would have without
 *  `hits` (on the data, on its halo). */
export function refLabelRows(lines: readonly { x: number; width: number }[], frame: readonly [number, number], gap: number, hits?: (index: number, left: number, row: number) => boolean): RefLabelPlace[] {
  const rows: [number, number][][] = [];
  const taken = (row: number, left: number, width: number): boolean => !!rows[row]?.some(([a, b]) => left < b + gap && a < left + width + gap);
  return lines.map(({ x, width }, index) => {
    const right = x + gap;
    const other = x - gap - width;
    const inside = (a: number): boolean => a >= frame[0] && a + width <= frame[1];
    const crossed = (a: number): boolean => lines.some((l) => l.x > a && l.x < a + width);
    const flip = inside(other) && (!inside(right) || (crossed(right) && !crossed(other)));
    const [near, far] = flip ? [other, right] : [right, other];
    let row = 0;
    while (taken(row, near, width)) row++;
    let spot: RefLabelPlace = { left: near, row };
    if (hits) {
      const sides = far === near ? [near] : [near, far];
      const free = firstFree(sides, Array.from({ length: MAX_REF_ROWS }, (_, r) => r), (a, r) => inside(a) && !crossed(a) && !taken(r, a, width) && !hits(index, a, r));
      if (free) spot = { left: free[0], row: free[1] };
    }
    (rows[spot.row] ??= []).push([spot.left, spot.left + width]);
    return spot;
  });
}
