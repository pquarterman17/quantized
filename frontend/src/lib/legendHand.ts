// Where a hand-placed legend stands: against the plot FRAME, pinned by the edge of the box nearest its frame edge, so it keeps that
// distance when the frame or the text changes size (window resize, export page, export fonts). Eager: the legend box writes it.

/** `PlotView.legendXY`. Four numbers `[x, y, px, py]`: a point of the box as frame fractions (x right, y DOWN) and which point
 *  (px 0 left / 1 right edge, py 0 top / 1 bottom edge); a fifth is the width in px its names wrap at, when it was picked up narrower
 *  than its rows. Two numbers: an older save, the box's top-left as fractions of the STAGE. */
export type LegendXY = [number, number] | [number, number, 0 | 1, 0 | 1] | [number, number, 0 | 1, 0 | 1, number];

/** One direction, frame fractions: a box wholly outside the frame pins the edge that faces it, so it grows away from the frame. */
const pin = (a: number, len: number): [number, 0 | 1] => {
  // on the frame line = outside; a box longer than the frame pins its top (left), so smaller export text does not move it
  const p = a + len <= 1e-3 || (len < 1 && a < 0.999 && 1 - a - len < a) ? 1 : 0;
  return [a + p * len, p];
};

/** The placement of the box at `left`, `top` (client px) on `stage`, against the stage's plot frame: the `--qz-frame-*`
 *  variables the plot publishes, else the stage itself. */
export function handPlace(left: number, top: number, width: number, height: number, stage: HTMLElement): [number, number, 0 | 1, 0 | 1] {
  const r = stage.getBoundingClientRect(), s = stage.style;
  const px = (name: string, or: number) => parseFloat(s.getPropertyValue("--qz-frame-" + name)) || or;
  const w = px("width", r.width), h = px("height", r.height);
  const x = pin((left - r.left - px("left", 0)) / w, width / w), y = pin((top - r.top - px("top", 0)) / h, height / h);
  return [x[0], y[0], x[1], y[1]];
}
