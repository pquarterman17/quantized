// Rectangle primitives over a decoded layer frame (`figure_geometry.py`, page
// units, top-left origin, y increasing downward). Shared by `originPanels.ts`
// (the tiled-grid classifier) and `originInsets.ts` (the inset containment
// rule) so neither imports the other's values.

export interface FrameQuad {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function isDegenerate(f: FrameQuad): boolean {
  return !(f.right > f.left) || !(f.bottom > f.top);
}

export function area(f: FrameQuad): number {
  return Math.max(0, f.right - f.left) * Math.max(0, f.bottom - f.top);
}

export function overlapArea(a: FrameQuad, b: FrameQuad): number {
  const l = Math.max(a.left, b.left);
  const r = Math.min(a.right, b.right);
  const t = Math.max(a.top, b.top);
  const bo = Math.min(a.bottom, b.bottom);
  if (r <= l || bo <= t) return 0;
  return (r - l) * (bo - t);
}
