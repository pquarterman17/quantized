/** `v` (degrees) in the convention of the axis `coords` — mirrors
 *  `calc/_box_frame.into_turn`: [0, 360) when the data go past 180, else
 *  [-180, 180) when they go below 0, and the 360-degree twin inside the data
 *  when the first choice falls outside them. */
export function intoTurn(v: number, coords: Float64Array): number {
  let first = Infinity;
  let last = -Infinity;
  for (const c of coords) {
    if (c < first) first = c;
    if (c > last) last = c;
  }
  const lo = last <= 180 && first < 0 ? -180 : 0;
  const r = (v - lo) % 360;
  const out = (r < 0 ? r + 360 : r) + lo;
  if (out >= first && out <= last) return out;
  return [out - 360, out + 360].find((t) => t >= first && t <= last) ?? out;
}
