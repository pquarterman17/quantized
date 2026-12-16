// A page of three or more coincident Origin layers whose layers above the first each draw their OWN Y axis with numbers (TEP Graph3 /
// Graph4: layer 1 on the left, layers 2 and 3 each a right-hand axis). The Stage has Y and Y2; the rest ride the app's Y3+ axes
// (lib/multiY.ts), which draw on screen and in the figure export one slot (60 pt) outside the one before, each with its own range, step
// and title. Layer 2 is Y2, layer 3 is Y3, layer 4 is Y4, ... (F-1174).
//
// What the file proves: each layer's Y range, step, title (or that Origin hides it) and the curves on it. What it does NOT prove, so the
// cautious default is taken and booked: the SIDE and the OFFSET of a layer's axis (nothing decoded names them; a fixed slot outside the
// right-hand axes) and the axis colour (ink, not the curve colour). Fails closed: every condition below has to hold for EVERY layer,
// else the page opens as before.

import type { OriginFigure } from "./types";
import { framesCoincide } from "./originPanels";
import { rightTitleLabel } from "./originHiddenTitles";
import type { ExtraYAxis } from "./multiYModel";

const MAX_EXTRA_Y = 6; // lib/multiY.ts (a lazy chunk this module must not pull in); `sanitizeYAxes` keeps six

const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
const hidden = (f: OriginFigure, axis: string): boolean => ((f as OriginFigure & { tick_labels_hidden?: string[] }).tick_labels_hidden ?? []).includes(axis);
const exchanged = (f: OriginFigure): boolean => !!(f as OriginFigure & { axes_exchanged?: boolean }).axes_exchanged;
const linearY = (f: OriginFigure): boolean => !f.y_log && Number.isFinite(f.y_from) && Number.isFinite(f.y_to) && f.y_to !== f.y_from;
const ownScale = (f: OriginFigure): boolean => (f.annotation_marks ?? []).length === 0 && (f.drawn_shapes ?? []).length === 0 && !f.row_range;
const plain = (f: OriginFigure): boolean => !f.curves?.some((c) => c.xRows || c.rowFilter || Object.keys(c).some((k) => /^(yErr|xErr|errBand)/.test(k))); // error bars would need their own scale

/** `{ host, right, extras }` for a family of 3 to 2 + MAX_EXTRA_Y layers on ONE frame and X range, with curves, linear in Y, every one above
 *  the first showing its own Y numbers; null otherwise. `right` rides Y2, `extras[i]` rides Y(3 + i). */
export function multiYLayerGroup<T extends { figure: OriginFigure }>(family: T[]): { host: T; right: T; extras: T[] } | null {
  if (family.length < 3 || family.length > 2 + MAX_EXTRA_Y) return null;
  const sorted = [...family].sort((a, b) => (a.figure.layer ?? 1) - (b.figure.layer ?? 1));
  const [host, right, ...extras] = sorted;
  const h = host.figure;
  if (!h.frame || !(h.curves ?? []).length || h.x_log || h.y_log) return null;
  for (const m of [right, ...extras]) {
    const f = m.figure;
    if (!f.frame || !framesCoincide(h.frame, f.frame) || !(f.curves ?? []).length) return null;
    if (f.x_log || !linearY(f) || !near(f.x_from, h.x_from) || !near(f.x_to, h.x_to)) return null;
    if (hidden(f, "y") || exchanged(f) !== exchanged(h) || !ownScale(f) || !plain(f)) return null;
  }
  return { host, right, extras };
}

/** The saved Y3+ axis of layer `f`: its own range and step, a linear scale, its title (Origin's hidden title stays blank), ink. */
export function extraYOf(f: OriginFigure): ExtraYAxis {
  return { lim: [f.y_from, f.y_to], scale: "linear", step: f.y_step && f.y_step > 0 ? f.y_step : null, fmt: null, label: rightTitleLabel(f), color: null };
}

/** `origin_overlay_yn`: axis number (3 for Y3) -> its overlay columns, given the first column after the right layer's and each extra layer's bound curves. */
export function yAxisColumns(first: number, layers: readonly (readonly unknown[])[]): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  let col = first;
  layers.forEach((l, i) => { out[3 + i] = l.map(() => col++); });
  return out;
}

/** The reader of `origin_overlay_yn`: `[axis number as text, columns]` pairs, [] for any other dataset. */
export function overlayYnColumns(data: { metadata?: Record<string, unknown> } | null | undefined): [string, number[]][] {
  const raw = data?.metadata?.origin_overlay_yn;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>).map(([n, v]): [string, number[]] => [n, Array.isArray(v) ? v.filter((c): c is number => Number.isInteger(c)) : []]);
}

/** How many overlay columns are hosted layers' curves (`origin_overlay_hosted`, F-1173): they sit after the main layer's, like the right layer's. */
export function overlayHostedCount(data: { metadata?: Record<string, unknown> } | null | undefined): number {
  const raw = data?.metadata?.origin_overlay_hosted;
  return raw && typeof raw === "object" && !Array.isArray(raw) ? Object.keys(raw).length : 0;
}
