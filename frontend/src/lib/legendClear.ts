// Where a legend after the first stands when it would cover an earlier legend (plan item 56 P59). Boxes in, offsets out: the first box (an
// earlier legend, or the first legend itself) never moves; each later box that overlaps a box before it is moved RIGHT until it is clear, if it then
// still fits inside the frame, otherwise DOWN below that box (back at its own left). The stored place never changes; only where it is drawn.
// Screen px, y down. The export's twin is `calc/figure_legend_clear.py`: the same arithmetic, pinned by `tests/fixtures/wire/legend_clear.json`
// which a vitest and a pytest both read. A plot with one legend has one box and gets (0, 0): not touched.

export interface ClearBox { x: number; y: number; w: number; h: number }

const overlap = (a: ClearBox, b: ClearBox): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function clearOffsets(boxes: readonly ClearBox[], frame: ClearBox, gap: number): [number, number][] {
  const placed: ClearBox[] = [];
  return boxes.map((b, i) => {
    let at = b;
    let dx = 0;
    let dy = 0;
    for (let n = 0; i > 0 && n <= placed.length + 1; n++) {
      const hit = placed.find((p) => overlap(at, p));
      if (!hit) break;
      const right = hit.x + hit.w + gap - b.x;
      if (b.x + right + b.w <= frame.x + frame.w) dx = right;
      else {
        dx = 0;
        dy = hit.y + hit.h + gap - b.y;
      }
      at = { ...b, x: b.x + dx, y: b.y + dy };
    }
    placed.push(at);
    return [dx, dy];
  });
}
