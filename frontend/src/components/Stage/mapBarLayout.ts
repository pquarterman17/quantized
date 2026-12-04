// Where a 2-D map's colour bar goes when its look is saved (`lib/mapLook.ts`: side, length, width, text size): the room it
// takes from the canvas (`barMargins`, read by `plotRect` and so by every overlay) and the boxes it is drawn in
// (`barGeometry`, read by the painter). One place, so the plot's frame, the pointer's hit test and the bar agree.
// A bar with no saved look never comes here: it is the legacy right-hand bar of `mapTextLayout.ts`.

import type { ResolvedBar } from "../../lib/mapLook";
import type { TextSizes } from "../../lib/niceTicks";
import type { MapMargins } from "./mapTextLayout";

const GAP = 14;
const MAX_BAND_SHARE = 0.5;

/** Tick label size, title size and thickness of the bar in CSS px, for a canvas `w` x `h`. */
export function barPx(bar: ResolvedBar, t: TextSizes, w: number, h: number): { tick: number; title: number; thick: number; labelsW: number; labelsH: number } {
  const tick = bar.size ?? t.legend;
  const title = bar.size === null ? t.title : bar.size + 3;
  const vertical = bar.side === "left" || bar.side === "right";
  const length = (bar.length / 100) * (vertical ? h : w);
  const chars = bar.format === "scientific" ? (bar.digits ?? 3) + 6 : bar.format === "fixed" ? 6 : 5;
  return { tick, title, thick: Math.max(6, Math.round((bar.width / 100) * length)), labelsW: Math.round(chars * 0.6 * tick), labelsH: Math.round(tick + 4) };
}

/** The room (px) the bar group takes on its side: gap, bar, its numbers and, when shown, its title. */
function extent(bar: ResolvedBar, px: ReturnType<typeof barPx>, title: boolean): number {
  if (!bar.show) return 0;
  const vertical = bar.side === "left" || bar.side === "right";
  const numbers = vertical ? px.labelsW + 8 : px.labelsH + 6;
  return GAP + px.thick + 4 + numbers + (title ? px.title + 4 : 0);
}

export interface MarginBase {
  left: number;
  top: number;
  bottom: number;
  t: TextSizes;
  yTitleX: number;
  xTitleY: number;
  barTitleX: number;
}

export function barMargins(w: number, h: number, bar: ResolvedBar, base: MarginBase): MapMargins {
  const px = barPx(bar, base.t, w, h || w * 0.6);
  const make = (title: boolean): MapMargins => {
    const e = extent(bar, px, title);
    const m: MapMargins = { ...base, right: 14, barTitle: title };
    if (bar.side === "right") m.right = Math.max(14, e);
    else if (bar.side === "left") {
      m.left += e;
      m.yTitleX += e;
    } else if (bar.side === "top") m.top += e;
    else m.bottom += e;
    return m;
  };
  const full = make(true);
  return full.left + full.right <= MAX_BAND_SHARE * w ? full : make(false);
}

export interface BarGeometry {
  vertical: boolean;
  /** The bar's own rectangle. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where the tick numbers sit relative to the bar: the side they are on. */
  labelSide: "right" | "left" | "top" | "bottom";
  px: ReturnType<typeof barPx>;
}

/** The bar's rectangle, centred along the plot side it follows, `bar.length` percent of it. */
export function barGeometry(rect: { x: number; y: number; w: number; h: number }, m: MapMargins, bar: ResolvedBar, W: number, H: number, t: TextSizes): BarGeometry {
  const px = barPx(bar, t, W, H);
  const e = extent(bar, px, m.barTitle);
  const len = (bar.length / 100) * (bar.side === "left" || bar.side === "right" ? rect.h : rect.w);
  if (bar.side === "right") return { vertical: true, x: rect.x + rect.w + GAP, y: rect.y + (rect.h - len) / 2, w: px.thick, h: len, labelSide: "right", px };
  if (bar.side === "left") return { vertical: true, x: e - GAP - px.thick, y: rect.y + (rect.h - len) / 2, w: px.thick, h: len, labelSide: "left", px };
  const x = rect.x + (rect.w - len) / 2;
  if (bar.side === "top") return { vertical: false, x, y: rect.y - GAP - px.thick, w: len, h: px.thick, labelSide: "top", px };
  return { vertical: false, x, y: rect.y + rect.h + m.bottom - e + GAP, w: len, h: px.thick, labelSide: "bottom", px };
}
