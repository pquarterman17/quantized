// Where the labels of vertical reference lines stand when the user gave them no place: beside their line at the top of the
// plot, right of it, or left of it where the frame or a neighbour's line is in the way on the right only, and one row lower when the place is taken. The export's
// twin is `calc/figure_refline_labels.py`; `tests/fixtures/wire/refline_label_rows.json` pins both.

/** The label boxes (canvas px) a plot drew last, so that an automatic legend keeps off them (lib/legendAutoPlace). */
export const refLabelBoxes = new WeakMap<object, { left: number; top: number; width: number; height: number }[]>();

export interface RefLabelPlace { left: number; row: number }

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
      search: for (let r = 0; r < MAX_REF_ROWS; r++) {
        for (const a of sides) {
          if (inside(a) && !crossed(a) && !taken(r, a, width) && !hits(index, a, r)) { spot = { left: a, row: r }; break search; }
        }
      }
    }
    (rows[spot.row] ??= []).push([spot.left, spot.left + width]);
    return spot;
  });
}
