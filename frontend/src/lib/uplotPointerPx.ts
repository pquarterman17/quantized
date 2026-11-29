// Data to plot-area px on any plot, upright or turned (lib/uplotPointer.ts has the notes). Kept apart from it: only
// the lazy pointer tools (lasso, Pick, the pick markers) place data, and the eager box tool must not carry it.
import type uPlot from "uplot";

import { turnedPlot } from "./uplotPointer";

/** The [horizontal, vertical] px of the data point (`x` on the X scale, `y` on scale `key`). */
export function dataToPx(u: uPlot, x: number, y: number, key: string): [number, number] {
  const [a, b] = [u.valToPos(x, "x", false), u.valToPos(y, key, false)];
  return turnedPlot(u) ? [b, a] : [a, b];
}

/** Does scale `key` run up the side (uPlot's `ori` 1: Y upright, X turned)? */
export const scaleVertical = (u: uPlot, key: string): boolean => (u.scales?.[key]?.ori ?? (key === "x" ? 0 : 1)) === 1; // a stand-in plot may have no scales

/** A mouse event's plot-area offset along scale `key`'s own axis: vertical for a scale uPlot runs up the side (X on
 *  a turned plot), horizontal otherwise. The one reading every drag tool (pan, measure, region stats, Integrate,
 *  Peak / FWHM, Live fit) takes, so a turned plot gives the numbers an upright one does over the same data. */
export function pointerOff(u: uPlot, rect: { left: number; top: number }, e: { clientX: number; clientY: number }, key: string): number {
  return scaleVertical(u, key) ? e.clientY - rect.top : e.clientX - rect.left;
}

/** The data value of scale `key` under a mouse event (`pointerOff` through `posToVal`). */
export const pointerVal = (u: uPlot, rect: { left: number; top: number }, e: { clientX: number; clientY: number }, key: string): number =>
  u.posToVal(pointerOff(u, rect, e, key), key);
