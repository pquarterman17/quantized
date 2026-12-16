// The axis lines Origin draws on an imported Statistics page (`axis_sides`, F-1260): the plot's frame is drawn on those sides only.
// Saved as `StatPicks.dist2Extra.frameSides` (SAFE-DROP: a release that does not know the key draws the full frame as before).

export const FRAME_SIDES = ["bottom", "top", "left", "right"] as const;
export type FrameSide = (typeof FRAME_SIDES)[number];

/** A stored list -> the sides in canonical order, or undefined: absent, not a list of known sides, empty, or all four (the full frame is the default). */
export function cleanFrameSides(raw: unknown): FrameSide[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const sides = FRAME_SIDES.filter((s) => raw.includes(s));
  if (sides.length === 0 || sides.length === FRAME_SIDES.length || raw.some((s) => !FRAME_SIDES.includes(s as FrameSide))) return undefined;
  return sides;
}
