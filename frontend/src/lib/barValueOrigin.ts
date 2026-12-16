// The data labels of an imported Origin column / bar plot (F-1270): text, size, offsets and where the text stands. The export's twin is
// `calc/figure_bar_value_origin.py` (+ `_draw`); `tests/fixtures/wire/bar_value_origin.json` pins both. Lazy with the marks chunk.
//
// `SeriesStyle.barValueOrigin = { position, ratio, dx, dy, percent? }`, decoded by `io/origin_project/opju_data_labels.py` (F-1250 to F-1254):
//  * `position` "outside": the text starts AT the end of its bar (no gap); "centre": centred on the bar;
//  * `ratio`: the label's size over Origin's tick-number size, clamped (`originTextSize.ratioOf`): the size drawn is that share of the
//    plot's tick label size, on screen and in every export width;
//  * `dx`, `dy`: Origin's Label/XOffset and YOffset; one unit is 0.0133 of the label's font size. On a column dx moves the text right and dy
//    along the bar (up on a positive one); on a horizontal bar dx moves it along the bar (right on a positive one, left on a negative one)
//    and dy up. A dy on a NEGATIVE column was never measured: that label is left out;
//  * `percent`: Origin's `#%` (the value times 100, no decimals).
// A separate key from `barValue`: a release that does not know it draws no label at all (a wrong number is worse than none).

import { RATIO_MAX, RATIO_MIN } from "./originTextSize";

export const OFFSET_EM = 0.0133;
export const MINUS = "−";
const MAX_UNITS = 1000;

export interface OriginLook {
  position: "outside" | "centre";
  ratio: number;
  dx: number;
  dy: number;
  percent: boolean;
}

const within = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** The validated look of a style's `barValueOrigin`, or null (a bad field reads the whole label as absent). */
export function cleanOriginLook(raw: unknown): OriginLook | null {
  if (typeof raw !== "object" || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (o.position !== "outside" && o.position !== "centre") return null;
  const dx = o.dx ?? 0, dy = o.dy ?? 0;
  if (!within(o.ratio, RATIO_MIN, RATIO_MAX) || !within(dx, 0, MAX_UNITS) || !within(dy, 0, MAX_UNITS)) return null;
  return { position: o.position, ratio: o.ratio, dx, dy, percent: o.percent === true };
}

const trim = (s: string): string => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);

/** Origin's general number text (proven by specimens, F-1270): 0 is "0"; under 0.001 or from 10 million up it is scientific ("1.23456E-4", "1E7"); any other
 *  value has at most 5 decimals, trailing zeros dropped. The true minus (U+2212) in front and in the exponent. */
export function originNumberText(v: number): string {
  if (v === 0 || !Number.isFinite(v)) return "0";
  const sign = v < 0 ? MINUS : "";
  const a = Math.abs(v);
  if (a >= 0.001 && a < 1e7) return sign + trim(a.toFixed(5));
  const [m, e] = a.toExponential(5).split("e");
  const exp = Number(e);
  return `${sign}${trim(m)}E${exp < 0 ? MINUS : ""}${Math.abs(exp)}`;
}

/** Origin's `#%`: the value times 100, no decimals, then "%" (-0.16 reads "-16%"). */
export function originPercentText(v: number): string {
  if (!Number.isFinite(v)) return "0%";
  const pct = Math.round(Number((Math.abs(v) * 100).toPrecision(12)));
  return `${v < 0 && pct ? MINUS : ""}${pct}%`;
}

export const originValueText = (v: number, look: OriginLook): string => (look.percent ? originPercentText(v) : originNumberText(v));

/** `[right, up]` of the offset in the same unit as `size`, or null (the label is left out: a dy on a negative column). `turned` = a horizontal bar. */
export function originShift(look: OriginLook, size: number, value: number, turned: boolean): [number, number] | null {
  const unit = OFFSET_EM * size;
  const sign = value < 0 ? -1 : 1;
  if (turned) return [sign * look.dx * unit, look.dy * unit];
  if (look.dy && sign < 0) return null;
  return [look.dx * unit, look.dy * unit];
}

export interface Box { x0: number; y0: number; x1: number; y1: number }

/** The box of a text `w` x `h` anchored at (x, y) with the canvas' alignment. */
export function textBox(x: number, y: number, w: number, h: number, ha: CanvasTextAlign, va: CanvasTextBaseline): Box {
  const x0 = ha === "center" ? x - w / 2 : ha === "right" ? x - w : x;
  const y0 = va === "middle" ? y - h / 2 : va === "bottom" ? y - h : y;
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

/** Two labels keep this share of the label's size apart (text never touches text). */
export const PAD_EM = 0.15;

const touches = (a: Box, b: Box, pad: number): boolean => a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.y0 < b.y1 + pad && b.y0 < a.y1 + pad;

/** Keep `box` (and say so) when it lies inside `area` and is not within `pad` of any of `kept`: text never stands over text, the legend or the frame. */
export function keepLabel(box: Box, area: Box, kept: Box[], edge: number, pad = 0): boolean {
  const inside = box.x0 >= area.x0 + edge && box.x1 <= area.x1 - edge && box.y0 >= area.y0 + edge && box.y1 <= area.y1 - edge;
  if (!inside || kept.some((k) => touches(box, k, pad))) return false;
  kept.push(box);
  return true;
}
