// Where the labels of vertical reference lines stand when the user gave them no place: beside their line at the top of the
// plot, right of it, or left of it where the frame or a neighbour's line is in the way on the right only, and one row lower when the place is taken. The export's
// twin is `calc/figure_refline_labels.py`; `tests/fixtures/wire/refline_label_rows.json` pins both.

/** The label boxes (canvas px) a plot drew last, so that an automatic legend keeps off them (lib/legendAutoPlace). */
export const refLabelBoxes = new WeakMap<object, { left: number; top: number; width: number; height: number }[]>();

export interface RefLabelPlace { left: number; row: number }

/** `lines`: each label's line (px) and text width, in drawing order; `frame`: the plot's left and right edge; `gap` px off the line. */
export function refLabelRows(lines: readonly { x: number; width: number }[], frame: readonly [number, number], gap: number): RefLabelPlace[] {
  const rows: [number, number][][] = [];
  return lines.map(({ x, width }) => {
    const right = x + gap;
    const other = x - gap - width;
    const inside = (a: number): boolean => a >= frame[0] && a + width <= frame[1];
    const crossed = (a: number): boolean => lines.some((l) => l.x > a && l.x < a + width);
    const flip = inside(other) && (!inside(right) || (crossed(right) && !crossed(other)));
    const left = flip ? other : right;
    let row = 0;
    while (rows[row]?.some(([a, b]) => left < b + gap && a < left + width + gap)) row++;
    (rows[row] ??= []).push([left, left + width]);
    return { left, row };
  });
}
