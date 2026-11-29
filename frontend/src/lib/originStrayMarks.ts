// A page's floating text that Origin hangs on one layer but places over another. Every layer records its marks in its
// OWN data coordinates, so a page-wide label such as "(b)" over the second panel is stored on the first layer with an
// x past that layer's axis. Pulled back inside its host (`clampIntoAxis`), every such label lands at the host's edge,
// piled on the others ("Nb", "(b)" and "(c)" at one point). The class is any page whose layers tile the page: a mark
// outside its host's frame belongs to the sibling panel whose frame holds it, found through the layers' shared page
// units (`figure.frame`). A mark no sibling holds stays where it was (the clamp), never guessed.

import type { OriginFigure } from "./types";

type Mark = NonNullable<OriginFigure["annotation_marks"]>[number];
type Frame = NonNullable<OriginFigure["frame"]>;

/** Where a value sits along an axis as a fraction (0 at `from`, 1 at `to`), in log10 space on a log axis. */
function fraction(v: number, from: number, to: number, log: boolean): number | null {
  if (![v, from, to].every(Number.isFinite) || from === to) return null;
  if (log && (v <= 0 || from <= 0 || to <= 0)) return null;
  const [f, t, x] = log ? [Math.log10(from), Math.log10(to), Math.log10(v)] : [from, to, v];
  return (x - f) / (t - f);
}

/** The inverse of `fraction`. */
const valueAt = (frac: number, from: number, to: number, log: boolean): number =>
  log ? 10 ** (Math.log10(from) + frac * (Math.log10(to) - Math.log10(from))) : from + frac * (to - from);

const usable = (f: OriginFigure): f is OriginFigure & { frame: Frame } =>
  !!f.frame && f.frame.right > f.frame.left && f.frame.bottom > f.frame.top;

/** A mark's position on the page, as fractions of its own host's frame. */
function pagePoint(f: OriginFigure & { frame: Frame }, m: Mark): { px: number; py: number; fx: number; fy: number } | null {
  const fx = fraction(m.x, f.x_from, f.x_to, f.x_log);
  const fy = fraction(m.y, f.y_from, f.y_to, f.y_log);
  if (fx == null || fy == null) return null;
  const { left, top, right, bottom } = f.frame;
  return { fx, fy, px: left + fx * (right - left), py: bottom - fy * (bottom - top) }; // page y runs down, data y up
}

export interface MovedMark { from: number; index: number; to: number; mark: Mark }

/** Split every layer's marks into those that stay (inside their own frame, or held by no sibling) and those that move to
 *  the sibling whose frame holds them, expressed in that sibling's data coordinates. `figures` is one page's layers. */
export function strayMarkMoves(figures: readonly OriginFigure[]): { kept: Mark[][]; moved: MovedMark[] } {
  const moved: MovedMark[] = [];
  const kept = figures.map((f, from) => {
    const marks = f.annotation_marks ?? [];
    if (!usable(f)) return [...marks];
    return marks.filter((m, index) => {
      const at = pagePoint(f, m);
      if (!at || (at.fx >= 0 && at.fx <= 1 && at.fy >= 0 && at.fy <= 1)) return true;
      const to = figures.findIndex((g, gi) => {
        if (gi === from || !usable(g)) return false;
        const { left, top, right, bottom } = g.frame;
        return at.px >= left && at.px <= right && at.py >= top && at.py <= bottom;
      });
      const g = figures[to];
      if (to < 0 || !usable(g)) return true;
      const gx = (at.px - g.frame.left) / (g.frame.right - g.frame.left);
      const gy = (g.frame.bottom - at.py) / (g.frame.bottom - g.frame.top);
      if (![g.x_from, g.x_to, g.y_from, g.y_to].every(Number.isFinite) || g.x_from === g.x_to || g.y_from === g.y_to) return true;
      if ((g.x_log && Math.min(g.x_from, g.x_to) <= 0) || (g.y_log && Math.min(g.y_from, g.y_to) <= 0)) return true;
      moved.push({
        from, index, to,
        mark: { ...m, x: valueAt(gx, g.x_from, g.x_to, g.x_log), y: valueAt(gy, g.y_from, g.y_to, g.y_log) },
      });
      return false;
    });
  });
  return { kept, moved };
}
