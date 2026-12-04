// The point-label layout (gap audit 8, LBL; setting: lib/pointLabels.ts). ONE pure
// function decides which points are labelled and with what text. The live canvas
// (Stage/usePointLabels) and the export request (lib/figurePointLabels.ts) both
// call it with the same inputs, and the export draws the list it returns, so the
// two cannot disagree.
//
// Rules (each has a test):
//  * Rows dropped from analysis (manual exclusion or the data filter) are never
//    labelled, and neither is a point with a non-finite x or y or a blank label.
//  * Selection: "all" labels every point, "selected" the rows selected in the
//    worksheet, "top" the N points furthest from zero in |y|. "all" refuses above
//    MAX_ALL_POINTS labelable points (stated, nothing drawn): pick Top N or Selected.
//  * Collision rule: the plot's extent (every plotted point) is cut into a
//    GRID_X x GRID_Y grid and each cell keeps one label, chosen by |y| (largest
//    first, then row order), so crowded labels thin deterministically, independent
//    of the pixel size. (With "Avoid overlaps" on, up to AVOID_MAX_LABELS labels skip
//    this grid: placement moves them apart instead and nothing is left out.) That also caps the labels at GRID_X * GRID_Y; a thinned
//    layout says how many were left out.
//  * Fail closed: a view the labels cannot honestly sit on (exchanged axes,
//    waterfall, grouped / encoded / faceted / two-axis plots, ...) draws none and
//    names why.

import { curveTexter } from "./curveLabelText";
import type { CurveLabelMode, CurveLabelPosition, CurveLabelWhat, CurveLabels, LabelLook, LabelSlot } from "./curveLabels";
import { textColumnCells } from "./originTextColumnCells";
import { perSeriesXData } from "./perSeriesX";
import { DEFAULT_TOP_N, MAX_ALL_POINTS, MAX_TOP_N, type PointLabels } from "./pointLabels";
import { sanitizeLabelAvoid } from "./pointLabelAvoid";
import { NO_LABELS, type LabelLayout, type LabelPoint } from "./pointLabelText";
import type { Dataset } from "./types";

// ---- The record of one curve (wave 53): validation, look and slot. Types: `lib/curveLabels.ts`; slot rule shared with `calc/figure_label_look.py`
// through `tests/fixtures/wire/curve_label_look.json`.

export const LABEL_MODES = ["off", "all", "every", "selected", "top"] as const;
export const LABEL_WHATS = ["column", "y", "x", "xy", "row"] as const;
export const LABEL_POSITIONS = ["above", "below", "left", "right", "centre"] as const;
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

/** A record's look, or null when it has none (the point is then drawn as every label always was). */
export function labelLook(spec: CurveLabels): LabelLook | null {
  const { position, offset, size, font, color, angle } = spec;
  const look: LabelLook = {
    ...(position ? { position } : {}), ...(offset !== undefined ? { offset } : {}), ...(size !== undefined ? { size } : {}),
    ...(font ? { font } : {}), ...(color ? { color } : {}), ...(angle ? { angle } : {}),
  };
  return Object.keys(look).length ? look : null;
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

// ---- The layout

export const GRID_X = 14;
export const GRID_Y = 10;
/** With "Avoid overlaps" on, up to this many labels are all kept (placement moves
 *  them and draws leader lines); past it the grid thins them as it does with the
 *  option off, because placement cost grows with the square of the label count. */
export const AVOID_MAX_LABELS = 200;

/** The one line the plot and the export print under the labels: a refusal
 *  ("Point labels are not drawn ...") or a thinning / empty note; null when none. */
export function layoutMessage(l: LabelLayout): string | null {
  return l.refusal ? `Point labels ${l.refusal}` : l.note;
}

export interface LabelViewState {
  xScale: string;
  yScale: string;
  exchangeXY: boolean;
  waterfall: number;
  waterfallDx: number;
  /** Any series drawn as horizontal bars turns the whole layer. */
  horizontalBars: boolean;
  /** A group split, an encoding, a facet grid or a secondary Y axis is bound. */
  split: boolean;
}

/** Why labels cannot be drawn on this view at all, or null. The export sends no
 *  labels in the same cases. */
export function pointLabelsViewRefusal(v: LabelViewState): string | null {
  if (v.xScale === "reciprocal" || v.yScale === "reciprocal") return "are not drawn on a reciprocal axis";
  if (v.exchangeXY) return "are not drawn with exchanged X and Y axes";
  if (v.horizontalBars) return "are not drawn on a graph turned by horizontal bars";
  if (v.waterfall !== 0 || v.waterfallDx !== 0) return "are not drawn on a waterfall (its offsets are display-only)";
  if (v.split) return "are not drawn with a group, encoding, facet or secondary Y axis";
  return null;
}

export interface LabelInputs {
  dataset: Pick<Dataset, "data" | "columnDesignations">;
  /** Rows dropped from analysis (`droppedRows`). */
  dropped: ReadonlySet<number>;
  xKey: number | null;
  /** The shown (not hidden) plotted channels, in draw order. */
  channels: readonly number[];
  /** A shown curve has a decade offset on a log Y axis (display-only). */
  logOffset: boolean;
  view: LabelViewState;
  /** The plot-wide setting of an older file: the default of every curve without a record of its own. */
  spec: PointLabels | null;
  /** The curves' own records (wave 53, `SeriesStyle.labels`), by channel. */
  curves?: ReadonlyMap<number, CurveLabels>;
  /** The worksheet selection for THIS dataset, or null when none. */
  selected: ReadonlySet<number> | null;
}

interface Cand { x: number; y: number; row: number; ch: number; s: number }

const usable = (scale: string, v: number): boolean => Number.isFinite(v) && (scale !== "log" || v > 0);
const tr = (scale: string, v: number): number => (scale === "log" ? Math.log10(v) : v);
const cellOf = (t: number, lo: number, hi: number, n: number): number =>
  hi > lo ? Math.min(n - 1, Math.floor(((t - lo) / (hi - lo)) * n)) : 0;

/** The record that rules curve `ch`: its own, else the plot-wide setting; null = no labels on it. */
function ruleOf(inp: LabelInputs, ch: number): CurveLabels | null {
  const own = inp.curves?.get(ch);
  const rule: CurveLabels | null = own ?? (inp.spec ? { ...inp.spec } : null);
  if (!rule || rule.mode === "off") return null;
  // A plot-wide label column (`what` absent) never labels its own curve: its value would be the curve's label of itself.
  return !own && rule.what === undefined && rule.key === ch ? null : rule;
}

/** Decide the labels. Never throws; a refusal is in `refusal`, a thinning or an
 *  empty result in `note`. */
export function layoutPointLabels(inp: LabelInputs): LabelLayout {
  const { data } = inp.dataset;
  const { view } = inp;
  const why = pointLabelsViewRefusal(view);
  if (why) return { ...NO_LABELS, refusal: why };
  if (inp.logOffset) return { ...NO_LABELS, refusal: "are not drawn with per-curve decade offsets" };
  if (perSeriesXData(inp.dataset, inp.xKey, inp.channels)) {
    return { ...NO_LABELS, refusal: "are not drawn when the curves sit on different X columns" };
  }
  const rules = new Map<number, CurveLabels>();
  for (const c of inp.channels) {
    const r = ruleOf(inp, c);
    if (r) rules.set(c, r);
  }
  if (rules.size === 0) return NO_LABELS;
  for (const r of rules.values()) {
    if ((r.what ?? "column") !== "column") continue;
    const gone = r.text !== undefined ? !textColumnCells(data, r.text) : (r.key ?? -1) < 0 || (r.key as number) >= (data.values[0]?.length ?? 0);
    if (gone) return { ...NO_LABELS, refusal: "cannot be drawn: the label column no longer exists" };
  }
  const wantsSelection = [...rules.values()].some((r) => r.mode === "selected");
  if (wantsSelection && [...rules.values()].every((r) => r.mode === "selected") && (!inp.selected || inp.selected.size === 0)) {
    return { ...NO_LABELS, note: "No rows selected: select rows in the worksheet to label them." };
  }
  const chans = [...rules.keys()];
  const n = data.values.length;
  const xAt = (r: number): number => (inp.xKey === null ? data.time[r] : data.values[r][inp.xKey]);
  const texts = new Map(chans.map((c) => [c, curveTexter(data, rules.get(c) as CurveLabels, c, xAt)]));

  // Pass 1: the plot's extent (every labelled curve's points) and how many "all" labels there are.
  let xLo = Infinity, xHi = -Infinity, yLo = Infinity, yHi = -Infinity, labelable = 0;
  for (let r = 0; r < n; r++) {
    if (inp.dropped.has(r)) continue;
    const x = xAt(r);
    if (!usable(view.xScale, x)) continue;
    for (const ch of chans) {
      const y = data.values[r][ch];
      if (!usable(view.yScale, y)) continue;
      const tx = tr(view.xScale, x), ty = tr(view.yScale, y);
      xLo = Math.min(xLo, tx);
      xHi = Math.max(xHi, tx);
      yLo = Math.min(yLo, ty);
      yHi = Math.max(yHi, ty);
      if (rules.get(ch)?.mode === "all" && (texts.get(ch) as (r: number) => string | null)(r) !== null) labelable++;
    }
  }
  if (labelable > MAX_ALL_POINTS) {
    const f = (v: number) => v.toLocaleString("en-US");
    return { ...NO_LABELS, refusal: `cannot be drawn: ${f(labelable)} points is over the ${f(MAX_ALL_POINTS)} limit for "All points" (choose Top N or Selected rows)` };
  }

  // Pass 2: the candidates of each curve for its own rows.
  const cands: Cand[] = [];
  for (const ch of chans) {
    const rule = rules.get(ch) as CurveLabels;
    const textOf = texts.get(ch) as (r: number) => string | null;
    const mine: Cand[] = [];
    let seen = 0;
    for (let r = 0; r < n; r++) {
      if (inp.dropped.has(r) || (rule.mode === "selected" && !inp.selected?.has(r))) continue;
      const x = xAt(r), y = data.values[r][ch];
      if (!usable(view.xScale, x) || !usable(view.yScale, y) || textOf(r) === null) continue;
      if (rule.mode === "every" && seen++ % (rule.every ?? 2) !== 0) continue; // the first point, then every n-th labelled point
      mine.push({ x, y, row: r, ch, s: inp.channels.indexOf(ch) });
    }
    if (rule.mode === "top") mine.sort((a, b) => Math.abs(b.y) - Math.abs(a.y) || a.row - b.row);
    cands.push(...(rule.mode === "top" ? mine.slice(0, rule.topN ?? DEFAULT_TOP_N) : mine));
  }
  cands.sort((a, b) => Math.abs(b.y) - Math.abs(a.y) || a.row - b.row || a.s - b.s);
  if (cands.length === 0) return { ...NO_LABELS, note: "No points with a label value to label." };
  const looks = new Map(chans.map((c) => [c, labelLook(rules.get(c) as CurveLabels)]));
  // "Avoid overlaps" (per curve, wave 53): the labels of those curves are placed (not thinned by the grid) so nothing is left out. When only
  // some curves ask, their points are flagged `av` and only they are placed; the others are drawn as plain labels. All curves = no flags.
  const avoiding = new Set(chans.filter((c) => rules.get(c)?.avoid));
  const mixed = avoiding.size > 0 && avoiding.size < chans.length;
  const exempt = avoiding.size > 0 && cands.filter((c) => avoiding.has(c.ch)).length <= AVOID_MAX_LABELS;
  const point = (c: Cand): LabelPoint => {
    const look = looks.get(c.ch);
    return { x: c.x, y: c.y, text: (texts.get(c.ch) as (r: number) => string | null)(c.row) as string, row: c.row, ch: c.ch, s: c.s, ...(look ? { look } : {}), ...(mixed && avoiding.has(c.ch) ? { av: true as const } : {}) };
  };
  // Collision rule: one label per grid cell, largest |y| first.
  const taken = new Set<number>();
  const points: LabelPoint[] = [];
  for (const c of cands) {
    if (exempt && avoiding.has(c.ch)) {
      points.push(point(c));
      continue;
    }
    const id = cellOf(tr(view.yScale, c.y), yLo, yHi, GRID_Y) * GRID_X + cellOf(tr(view.xScale, c.x), xLo, xHi, GRID_X);
    if (taken.has(id)) continue;
    taken.add(id);
    points.push(point(c));
  }
  const left = cands.length - points.length;
  const note = left > 0 ? `${points.length} of ${cands.length} labels drawn; ${left} crowded ${left === 1 ? "label" : "labels"} left out` : null;
  return { points, note, refusal: null };
}
