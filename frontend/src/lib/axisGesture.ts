// The maths of the gestures made ON an axis (drag to pan, drag an end to
// stretch, wheel / pinch to zoom, arrow keys). Pure, and in PIXELS along the
// axis: a gesture is "the old view's pixel span [0, len] becomes [p0, p1]",
// and the new limits are read back through the axis' own pixel -> value
// transform. So linear, log, 1/x, probability, date, broken and reversed axes
// all behave the same on screen (a log axis pans by decades) with no per-scale
// arithmetic here. Pixel 0 is the left of a horizontal axis and the TOP of a
// vertical one (uPlot's own convention).

export type PxSpan = [number, number];
/** Which third of an axis the pointer is in: its pixel-0 end, the middle, its far end. */
export type AxisZone = "start" | "pan" | "end";
/** What values an axis can hold: anything, above zero (log, 1/x), or inside a probability scale. */
export type AxisDomain = "any" | "positive" | "percent" | "fraction";

export const ZOOM_STEP = 1.18; // the plot-area wheel's step (lib/uplotTools.wheelZoomPlugin)
/** An arrow key moves this fraction of the axis. */
export const PAN_FRAC = 0.1;
/** A stretched end stays at least this far from the fixed end, in pixels (10x zoom out per 1/10 of the grip). */
const MIN_GRIP_PX = 8;

export function zoneAt(pos: number, len: number): AxisZone {
  return pos < len / 3 ? "start" : pos > (len * 2) / 3 ? "end" : "pan";
}

/** The pointer moved `delta` px along the axis: the values follow it. */
export const panPx = (len: number, delta: number): PxSpan => [-delta, len - delta];

/** Zoom by `factor` (< 1 zooms in) holding the value under pixel `at`. */
export const zoomPx = (len: number, at: number, factor: number): PxSpan => [at - at * factor, at + (len - at) * factor];

/** Drag one end: the value grabbed at `from` follows the pointer to `to` while the OTHER end stays put. A pointer
 *  dragged onto or past the fixed end is held just short of it, so the range never collapses or flips. */
export function stretchPx(len: number, from: number, to: number, end: "start" | "end"): PxSpan {
  const fixed = end === "start" ? len : 0;
  const dir = end === "start" ? -1 : 1;
  const grip = Math.max(MIN_GRIP_PX, (from - fixed) * dir);
  const now = Math.max(MIN_GRIP_PX, (to - fixed) * dir);
  const far = fixed + dir * len * (grip / now);
  return end === "start" ? [far, len] : [0, far];
}

function inDomain(v: number, domain: AxisDomain): boolean {
  if (!Number.isFinite(v) || Math.abs(v) > 1e300) return false;
  if (domain === "positive") return v > 0;
  if (domain === "percent") return v > 0 && v < 100;
  if (domain === "fraction") return v > 0 && v < 1;
  return true;
}

/** The limits `[min, max]` of pixel span `px`, or null when they would not be a drawable range: non-finite, outside the
 *  scale's domain, empty, or folded back (past a 1/x axis' pole). `keep` is the end a stretch holds still: its value is
 *  the current one exactly, not a pixel round trip of it. */
export function rangeFromPx(
  toValue: (px: number) => number,
  px: PxSpan,
  len: number,
  current: readonly [number, number],
  domain: AxisDomain,
  keep?: "start" | "end",
): [number, number] | null {
  const [v0, v1] = [toValue(0), toValue(len)];
  const exact = (v: number) => (Math.abs(v - current[0]) <= Math.abs(v - current[1]) ? current[0] : current[1]);
  const a = keep === "start" ? exact(v0) : toValue(px[0]);
  const b = keep === "end" ? exact(v1) : toValue(px[1]);
  if (!inDomain(a, domain) || !inDomain(b, domain) || Math.sign(b - a) !== Math.sign(v1 - v0)) return null;
  const [min, max] = a < b ? [a, b] : [b, a];
  // Far below what a double can tick apart.
  return max - min > Math.max(Math.abs(min), Math.abs(max)) * 1e-11 && max - min > 1e-300 ? [min, max] : null;
}

/** A wheel event over an axis, as the gesture it means. `pan` carries a pointer-style delta (what `panPx` takes). */
export type WheelIntent = { kind: "zoom"; factor: number } | { kind: "pan"; delta: number } | null;

/** Wheel = zoom (a mouse notch is one step; a touchpad's small deltas are proportional). Pinch arrives as Ctrl+wheel
 *  with small deltas and is scaled up. Shift+wheel, or a sideways two-finger swipe on a horizontal axis, pans it. */
export function wheelIntent(
  e: { deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean; shiftKey: boolean },
  horizontal: boolean,
): WheelIntent {
  const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1;
  const [dx, dy] = [e.deltaX * unit, e.deltaY * unit];
  if (e.shiftKey && !e.ctrlKey) return dy || dx ? { kind: "pan", delta: -(dy || dx) } : null;
  if (Math.abs(dx) > Math.abs(dy)) return horizontal ? { kind: "pan", delta: -dx } : null;
  if (!dy) return null;
  // A notch reads 100-120 px at 100 % scaling and as little as 50 at 200 %; pinch deltas are a few px each.
  const notch = e.ctrlKey ? 25 : 50;
  return { kind: "zoom", factor: ZOOM_STEP ** Math.max(-1, Math.min(1, dy / notch)) };
}

/** A keystroke on a focused axis. Arrows move toward that end of the screen (Right / Up = the far right / top), so a
 *  reversed axis behaves as it looks. */
export function keyIntent(key: string, horizontal: boolean, len: number): PxSpan | "auto" | null {
  if (key === "Home" || key === "0") return "auto";
  if (key === "+" || key === "=") return zoomPx(len, len / 2, 1 / ZOOM_STEP);
  if (key === "-" || key === "_") return zoomPx(len, len / 2, ZOOM_STEP);
  const toward = key === "ArrowRight" || key === "ArrowUp" ? 1 : key === "ArrowLeft" || key === "ArrowDown" ? -1 : 0;
  if (!toward) return null;
  // A window moving right is a positive pixel shift; moving up is a negative one.
  return panPx(len, (horizontal ? -toward : toward) * PAN_FRAC * len);
}
