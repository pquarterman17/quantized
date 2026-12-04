// Labels on the points of ONE curve (wave 53, Origin's data labels of a curve): what is written (the Y value, X, "(x, y)", the row number or a
// column), which rows, the number format, where it stands, its size, font, colour and angle. One record per curve in `SeriesStyle.labels`;
// the plot-wide `PlotView.pointLabels` of older files is the default of every curve without its own record. Pure and LAZY (the layout
// chunk and the popup): the eager code only needs to know whether any curve has a record. A saved record is validated where it is READ.
//
// The layout is `lib/pointLabelLayout.ts` (one list for the canvas and the export, as before); this module holds the look rules, shared with
// `calc/figure_point_labels.py` through `tests/fixtures/wire/curve_label_look.json`.

import { sanitizeLabelAvoid, type LabelAvoid } from "./pointLabelAvoid";
import { DEFAULT_TOP_N, MAX_TOP_N } from "./pointLabels";

export const LABEL_MODES = ["off", "all", "every", "selected", "top"] as const;
export type CurveLabelMode = (typeof LABEL_MODES)[number];
export const LABEL_WHATS = ["column", "y", "x", "xy", "row"] as const;
export type CurveLabelWhat = (typeof LABEL_WHATS)[number];
export const LABEL_POSITIONS = ["above", "below", "left", "right", "centre"] as const;
export type CurveLabelPosition = (typeof LABEL_POSITIONS)[number];
export type CurveLabelFmt = "auto" | "fixed" | "sci";

/** The record of one curve. `mode: "off"` writes nothing for this curve (even where the plot-wide setting would). A record of an older
 *  file (`PlotView.pointLabels`: key, text, mode, topN, avoid) is one too: `what` absent = a column, never the curve's own. */
export interface CurveLabels {
  mode: CurveLabelMode;
  what?: CurveLabelWhat;
  /** The label column (a channel index) or a text column picked by name, for `what` = "column". */
  key?: number;
  text?: string;
  topN?: number;
  every?: number;
  fmt?: CurveLabelFmt;
  digits?: number;
  position?: CurveLabelPosition;
  /** Distance from the point, points (0 to 40; 3 when absent). */
  offset?: number;
  /** Text size, points (4 to 72; the export's small label size when absent). */
  size?: number;
  font?: string;
  /** `#rrggbb`; absent = the curve's colour. */
  color?: string;
  /** Degrees, counter-clockwise, -90 to 90. */
  angle?: number;
  avoid?: LabelAvoid;
}

export const LABEL_EVERY_MAX = 100000;
export const LABEL_OFFSET = { min: 0, max: 40, dflt: 3 } as const;
export const LABEL_SIZE = { min: 4, max: 72 } as const;
const HEX = /^#[0-9a-fA-F]{6}$/;
const within = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** A stored record -> a valid one, or null (absent). Fails closed per field; a column that is not an index or a name is no column. */
export function cleanCurveLabels(raw: unknown): CurveLabels | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (!LABEL_MODES.includes(o.mode as CurveLabelMode)) return null;
  const out: CurveLabels = { mode: o.mode as CurveLabelMode };
  if (LABEL_WHATS.includes(o.what as CurveLabelWhat)) out.what = o.what as CurveLabelWhat;
  if (typeof o.text === "string" && o.text) out.text = o.text;
  else if (typeof o.key === "number" && Number.isInteger(o.key) && o.key >= 0) out.key = o.key;
  if (Number.isInteger(o.topN) && within(o.topN, 1, MAX_TOP_N)) out.topN = o.topN as number;
  if (Number.isInteger(o.every) && within(o.every, 2, LABEL_EVERY_MAX)) out.every = o.every as number;
  if (o.fmt === "fixed" || o.fmt === "sci") out.fmt = o.fmt;
  if (Number.isInteger(o.digits) && within(o.digits, 0, 8)) out.digits = o.digits as number;
  if (LABEL_POSITIONS.includes(o.position as CurveLabelPosition)) out.position = o.position as CurveLabelPosition;
  if (within(o.offset, LABEL_OFFSET.min, LABEL_OFFSET.max)) out.offset = o.offset;
  if (within(o.size, LABEL_SIZE.min, LABEL_SIZE.max)) out.size = o.size;
  if (typeof o.font === "string" && o.font.trim() && o.font.length <= 80) out.font = o.font;
  if (typeof o.color === "string" && HEX.test(o.color)) out.color = o.color.toLowerCase();
  if (within(o.angle, -90, 90) && o.angle !== 0) out.angle = o.angle;
  const avoid = sanitizeLabelAvoid(o.avoid);
  if (avoid) out.avoid = avoid;
  return out;
}

/** The record of each curve that has one (channel -> record), from the style map. */
export function curveLabelRecords(styles: Readonly<Record<number, { labels?: unknown } | undefined>>): Map<number, CurveLabels> {
  const out = new Map<number, CurveLabels>();
  for (const [ch, st] of Object.entries(styles)) {
    const rec = st?.labels === undefined ? null : cleanCurveLabels(st.labels);
    if (rec) out.set(Number(ch), rec);
  }
  return out;
}

/** The look fields of a record that differ from the plain label (the export's small label up and to the right, in the curve's colour). */
export interface LabelLook {
  position?: CurveLabelPosition;
  offset?: number;
  size?: number;
  font?: string;
  color?: string;
  angle?: number;
}

/** A record's look, or null when it has none (the point is then drawn as every label always was). */
export function labelLook(spec: CurveLabels): LabelLook | null {
  const { position, offset, size, font, color, angle } = spec;
  const look: LabelLook = {
    ...(position ? { position } : {}), ...(offset !== undefined ? { offset } : {}), ...(size !== undefined ? { size } : {}),
    ...(font ? { font } : {}), ...(color ? { color } : {}), ...(angle ? { angle } : {}),
  };
  return Object.keys(look).length ? look : null;
}

export interface LabelSlot {
  /** Offset of the anchor from the point, points: right and up are positive. */
  dx: number;
  dy: number;
  ha: "left" | "center" | "right";
  va: "top" | "middle" | "bottom" | "baseline";
}

/** Where a label stands against its point: the one rule of the canvas and the export (`calc/figure_point_labels.label_slot`). No position =
 *  the diagonal slot every label had (up and right, by the baseline) at the offset; a position puts the text centred on that side. */
export function labelSlot(look: Pick<LabelLook, "position" | "offset"> | null): LabelSlot {
  const d = look?.offset ?? LABEL_OFFSET.dflt;
  switch (look?.position) {
    case "above": return { dx: 0, dy: d, ha: "center", va: "bottom" };
    case "below": return { dx: 0, dy: -d, ha: "center", va: "top" };
    case "left": return { dx: -d, dy: 0, ha: "right", va: "middle" };
    case "right": return { dx: d, dy: 0, ha: "left", va: "middle" };
    case "centre": return { dx: 0, dy: 0, ha: "center", va: "middle" };
    default: return { dx: d, dy: d, ha: "left", va: "baseline" };
  }
}

export { DEFAULT_TOP_N };
