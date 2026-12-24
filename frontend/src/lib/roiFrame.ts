/** `v` mod 360 on the data's own branch, [-180, 180) or [0, 360) — mirrors
 *  `calc/_box_frame.into_turn`. */
export function intoTurn(v: number, coords: Float64Array): number {
  const lo = coords.some((c) => c < 0) ? -180 : 0;
  const r = (v - lo) % 360;
  return (r < 0 ? r + 360 : r) + lo;
}
