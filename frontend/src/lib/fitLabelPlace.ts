// Where a fit-result text goes on its graph by default (pure).
//
// The label is a text box (`corner`) pinned in DATA coordinates to the least
// crowded corner of the fitted data's box, inset a little from the edge. Data
// coordinates are the one frame the screen and the export share: a page
// fraction lands on the y-axis tick labels on screen and above the axes in the
// file, because the two lay their margins out differently. The corner is the
// emptiest of the four (a decay's label goes top right, a rise's top left), so
// the text does not sit on the curve it describes.

export type LabelCorner = true | "tr" | "bl" | "br";

export interface LabelPlace {
  x: number;
  y: number;
  /** The text box's anchor point: `true` = top-left, else that corner of the box. */
  corner: LabelCorner;
}

/** Share of the data box's width and height a label is assumed to cover. */
function boxShare(lines: number, widestLine: number): { w: number; h: number } {
  return {
    w: Math.min(0.62, 0.03 + widestLine * 0.0105),
    h: Math.min(0.5, 0.05 + lines * 0.062),
  };
}

const INSET = 0.03;
// Top corners win a tie (that is where a reader looks first), right before left.
const CORNERS: { corner: LabelCorner; right: boolean; top: boolean }[] = [
  { corner: "tr", right: true, top: true },
  { corner: true, right: false, top: true },
  { corner: "br", right: true, top: false },
  { corner: "bl", right: false, top: false },
];

/** The default spot for `text` over data (`x`, `y`), or null when the data has
 *  no finite box (the caller keeps its page placement). */
export function fitLabelPlace(
  x: readonly number[], y: readonly number[], text: string, avoid: readonly LabelCorner[] = [],
): LabelPlace | null {
  const px: number[] = [];
  const py: number[] = [];
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const xi = x[i]!;
    const yi = y[i]!;
    if (Number.isFinite(xi) && Number.isFinite(yi)) { px.push(xi); py.push(yi); }
  }
  if (px.length === 0) return null;
  const x0 = Math.min(...px), x1 = Math.max(...px), y0 = Math.min(...py), y1 = Math.max(...py);
  const sx = x1 - x0, sy = y1 - y0;
  if (!(sx > 0) || !(sy > 0)) return null;
  const rows = text.split("\n");
  const { w, h } = boxShare(rows.length, Math.max(...rows.map((r) => r.length)));
  let best = CORNERS[0]!;
  let bestCount = Infinity;
  for (const c of CORNERS) {
    if (avoid.includes(c.corner)) continue;
    // The label's box, in unit coordinates of the data box (y up).
    const bx0 = c.right ? 1 - INSET - w : INSET;
    const bx1 = bx0 + w;
    const by1 = c.top ? 1 - INSET : INSET + h;
    const by0 = by1 - h;
    let count = 0;
    for (let i = 0; i < px.length; i++) {
      const u = (px[i]! - x0) / sx, v = (py[i]! - y0) / sy;
      if (u >= bx0 && u <= bx1 && v >= by0 && v <= by1) count++;
    }
    if (count < bestCount) { best = c; bestCount = count; }
  }
  return {
    x: best.right ? x1 - INSET * sx : x0 + INSET * sx,
    y: best.top ? y1 - INSET * sy : y0 + INSET * sy,
    corner: best.corner,
  };
}

/** The default `at` ([left, top, width, height], fractions of the AXES box, as
 *  a table layer is placed) of a results table of `size` over the data: in the
 *  emptiest corner not in `avoid` (the fit label's). */
export function fitTableAt(
  x: readonly number[], y: readonly number[], size: readonly [number, number], avoid: readonly LabelCorner[],
): [number, number, number, number] | null {
  const [w, h] = size;
  const place = fitLabelPlace(x, y, "x".repeat(Math.round((w - 0.03) / 0.0105)) + "\n".repeat(Math.round((h - 0.05) / 0.062)), avoid);
  if (!place) return null;
  const right = place.corner === "tr" || place.corner === "br";
  const top = place.corner === true || place.corner === "tr";
  return [right ? 1 - w - 0.02 : 0.02, top ? 0.02 : 1 - h - 0.02, w, h];
}
