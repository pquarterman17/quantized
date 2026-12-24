// "Menu aim": is the pointer on its way to an open flyout? Pure geometry for
// components/overlays/useSubmenuHover.ts, so a diagonal move across sibling
// rows does not close the flyout the user is heading for.

export interface Point {
  x: number;
  y: number;
}
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Extra height at the flyout's near edge, so grazing a corner still counts. */
export const AIM_PAD = 8;

const side = (p: Point, a: Point, b: Point): number => (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y);

/** Is `p` inside (or on) the triangle `a b c`? */
export function inTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const d = [side(p, a, b), side(p, b, c), side(p, c, a)];
  return !(d.some((v) => v < 0) && d.some((v) => v > 0));
}

/** True when the move `from` -> `to` stays inside the triangle between `from`
 *  and the flyout's near edge (left edge for a flyout on the right, and the
 *  other way round). A pointer that did not move, or that moves straight up or
 *  down, is not aiming. */
export function aimingAt(from: Point | null, to: Point, flyout: Box): boolean {
  if (!from || (from.x === to.x && from.y === to.y)) return false;
  const rightward = (flyout.left + flyout.right) / 2 >= from.x;
  const x = rightward ? flyout.left : flyout.right;
  // Level with or past the near edge: nothing left to cross.
  if (rightward ? from.x >= x : from.x <= x) return false;
  return inTriangle(to, from, { x, y: flyout.top - AIM_PAD }, { x, y: flyout.bottom + AIM_PAD });
}
