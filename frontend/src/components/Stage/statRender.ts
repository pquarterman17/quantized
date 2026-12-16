// Canvas2D rendering for the statistical-plot stage (gap #16): box/whisker,
// violin, Q-Q, and histogram+fit — one dispatcher over a small discriminated
// union so StatStage stays a thin shell (the MapStage / mapRender.ts split).
// All scale/layout math is pulled from lib/statstage (pure, unit-tested);
// this file only turns already-computed numbers into canvas calls, so it's
// testable via a real jsdom/node-canvas raster (mapRender.test.ts's pattern)
// without any React/store dependency.
//
// The box-family marks (raw-point jitter overlay, mean+-CI marker, and the
// points-only "strip" mode -- JMP_GAP J5) live in `statRenderBox.ts`, split
// out to keep this dispatcher from re-growing past the god-module ceiling
// (same MapStage/mapRender.ts precedent this file's own split follows); the
// shared axis helpers below are exported so that module can reuse them
// rather than duplicating axis-drawing code.

import type { BarChartData } from "../../lib/barlayout";
import type { AxisSlot } from "../../lib/groupAxis";
import type { HistOpts } from "../../lib/statHistOpts";
import type { StatView } from "../../lib/statInset";
import { glyphColor } from "../../lib/statColor";
import type { ComparisonMarks } from "../../lib/statComparisons";
import type { ResolvedStatMarks } from "../../lib/statMarks";
import { axisLabelsOf, axisStyleOf, axisTextOf, drawMarks, violinValueDomain } from "./statDrawMarks";
import { categoryAxisLayout, drawCategoryAxis } from "./statRenderAxes";
import {
  violinOutline,
  type BoxStat,
  type IndexedGroupSpec,
} from "../../lib/statstage";
import { legendBand, type PageMarks } from "./statPageMarks";
import type { LegendObject } from "./statLegendObjects";
import { barLegendBand } from "./statBarLegendPlace";
import { letterRoom, type LetterSource } from "./statLetterRoom";
import { drawComparisons } from "./statDrawComparisons";
import { drawPanelNote } from "./statPanelEmpty";
import { drawPageMarks } from "./statDrawPageMarks";
import { drawBar } from "./statRenderBar";
import { drawBoxesWithMarks, drawJitteredPoints, drawStrip, drawSummaryMarker } from "./statRenderBox";
import { drawCdf, type CdfDraw, type RugDraw } from "./statRenderCdf";
import { drawHistogram } from "./statRenderHist";
import { drawMarginal, type MarginalDraw } from "./statRenderMarginal";
import { drawLollipop, drawPaired, drawSideViolin, lollipopLeft, type LollipopDraw, type PairedDraw, type SideViolinDraw } from "./statRenderDist3";
import { drawQQ } from "./statRenderQQ";
import { qqLegendBand } from "./statQQLegend";
import { drawPareto, paretoMargins, rightMargin, type ParetoDraw } from "./statRenderPareto";
import { drawRightValueAxis } from "./statRightAxisPaint";
import type { RightAxisDraw } from "../../lib/statRightAxis";
import { drawRidgeline, ridgelineLeft, type RidgelineDraw } from "./statRenderRidgeline";
import { drawEmptySlotMarkers, drawSlotCounts, slotPlan } from "./statRenderSlots";
import { clipToView } from "./statViewClip";
import { markScale } from "../../lib/statMarkRule";
import { paintViolin, violinLooksOf } from "./statViolinLookPaint";
import { drawSlotSelection, type StatSelectionMarks } from "./statRenderSelection";
import { textSizes, type TextSizes } from "../../lib/niceTicks";
import type { StatAxisView } from "../../lib/statAxisView";
import { drawNumericXAxis, drawUncaptionedTitles, drawValueAxis } from "./statAxisDraw";
import { axisDomain, captureAxes, paintWithAxes, valueY, type DrawnAxis } from "./statAxisPaint";
import { legendRoom } from "./statHistCumulative";
import { noteBand } from "./statHistNote";
import type { QQLooks } from "../../lib/statQQLooks";
import { leftMargin, numericBottom } from "./statTextLayout";
import { forgetDrawnTexts } from "./statTitleHit";

const MARGIN = { left: 60, right: 20, top: 20, bottom: 48 };

export interface ViolinGroup {
  label: string;
  x: number[];
  density: number[];
  /** [q1, median, q3] — drawn as a thin inner reference box (seaborn style). */
  quartiles: [number, number, number];
  n: number;
}

/** One group's raw finite points (rowIndex-tagged) for the "show points"
 *  jittered overlay (JMP_GAP J5 #1) — structurally the same shape
 *  `resolveGroupsIndexed` returns (`lib/statschooser.IndexedGroupSpec`). */
export type BoxPointsGroup = IndexedGroupSpec;

/** P2.6 box 2, on every categorical draw: `slots` places the plotted groups on
 *  an axis that may carry EMPTY slots (`lib/groupAxis`; absent = one slot per
 *  group, as before), and `showN` gates the `n=` captions (absent = shown, the
 *  stage's long-standing behaviour). */
export interface CategoryAxisMarks {
  slots?: AxisSlot[] | null;
  showN?: boolean;
  /** P2.6 box 4: the linked row selection, painted over the plot. */
  selection?: StatSelectionMarks | null;
  /** Selected ORIGINAL dataset rows (the same index space `IndexedPoint.
   *  rowIndex` counts in), present only when `selection?.ringPoints` — the
   *  box/strip point renderer (`statRenderBox.drawJitteredPoints`) reads
   *  this DIRECTLY to decide which points get a ring, rather than through a
   *  copy carried inside `StatSelectionMarks` (P2.6 review finding 7). */
  selectedRows?: ReadonlySet<number> | null;
  /** P2.6 box 1: points / jitter / summary / error bars / label options
   *  (`lib/statMarks.resolveStatMarks`). Absent = the legacy flags below
   *  (`statDrawMarks.drawMarks`). */
  marks?: ResolvedStatMarks | null;
  /** Review finding 4: the STRUCTURAL signal for a two-tier nested axis —
   *  the nest (second factor) column's own display name when one is
   *  active, null/absent otherwise. Whether a label is drawn/exported in
   *  two tiers must never be read off the label TEXT (a flat category
   *  value containing " / ", e.g. "Co / Pt", would then be misread as
   *  nested) — it is exactly whether this is set, mirroring `groupLabel`'s
   *  own "channel" vs `"{col} / {col}"` split (`useStatStage`'s `nestCol`,
   *  null outside box/violin/strip). Also used to split a composite label
   *  at ITS marker (`lib/statMarks.nestedTiers`), not the first
   *  `NESTED_LABEL_SEP` in the string, so a NESTED outer level whose own
   *  text contains " / " groups correctly too. */
  nestLabel?: string | null;
  /** An Origin page's tick text, one per AXIS slot (`statLiveText`: the page's label row read live off the drawn columns); it
   *  replaces the slot labels on screen and in the export. Absent = the column names. */
  tickText?: readonly string[] | null;
  /** Equal neighbours of `tickText` are drawn as ONE centred cell: set only when at least two neighbours are equal. */
  tickMerge?: boolean;
  /** P1.4 Color-by: each plotted group's colour LEVEL (`lib/statColor`; bar:
   *  each drawn category's), null/absent = coloured by position. */
  colorLevels?: (number | null)[] | null;
  /** Significance brackets / compact letters, already laid out
   *  (`statCompareLayout`); null/absent = none drawn. */
  comparisons?: ComparisonMarks | null;
  /** The Stat inset's window over the value axis (`StatInsetBox`); absent = the whole plot. */
  view?: StatView | null;
  /** The reason a panel of an Origin page draws nothing (`statPanelEmpty`), painted inside its frame; absent = none. */
  panelNote?: string | null;
  /** An Origin page's colour legend and significance stars, resolved live (`statPageMarks`); null/absent = none. */
  pageMarks?: PageMarks | null;
  /** The plot's own legend setting (`PlotView.showLegend`, stamped by the stage): false draws no colour legend; absent = drawn. */
  showLegend?: boolean;
}

/** What a painter is handed; `axes` (stamped by the stage) is the page's axis settings (`lib/statAxisView`), absent = none. */
export type StatDrawData = StatDrawUnion & { bandScale?: number; bandDrop?: { x: boolean; y: boolean }; axes?: StatAxisView | null; logDropped?: number; logRefused?: string };
type StatDrawUnion =
  | {
      mode: "box";
      boxes: BoxStat[];
      valueLabel: string;
      groupLabel: string;
      /** Raw finite values (rowIndex-tagged) per group for the "show points"
       *  jittered overlay (JMP_GAP J5 #1) — absent/null when the toggle is
       *  off, so `drawBoxesWithMarks` simply skips the overlay. Index-aligned
       *  with `boxes` (same group order). */
      points?: BoxPointsGroup[] | null;
      /** F-967: some groups sit on a right-hand Y axis (`withRightAxis`); absent = one axis. */
      right?: RightAxisDraw;
    } & CategoryAxisMarks
  | ({
      mode: "violin";
      violins: ViolinGroup[];
      valueLabel: string;
      groupLabel: string;
      /** P2.6 box 1: each group's raw points (index-aligned with `violins`)
       *  when the marks show any. */
      points?: BoxPointsGroup[] | null;
      /** P2.6 box 1: each group's box stats (index-aligned with `violins`)
       *  for the summary marker and its error bar. */
      boxes?: BoxStat[] | null;
      right?: RightAxisDraw;
    } & CategoryAxisMarks)
  | {
      mode: "qq";
      theo: number[];
      obs: number[];
      slope: number;
      intercept: number;
      dist: string;
      valueLabel: string;
      /** Opt-in (`lib/statQQOpts`): the confidence band's edges at each point's theoretical quantile. */
      band?: { lower: number[]; upper: number[]; axis?: string };
      /** "data": the sample on X and the theoretical quantiles on Y. */
      orientation?: "data";
      /** A log value axis: the log-normal plot, the line is `ln y = slope * t + intercept` (`lib/statLogMask`). */
      log?: boolean;
      /** Opt-in (`lib/statQQBox`): the rows of the statistics box. */
      stats?: readonly ("mean" | "sd" | "n" | "ad" | "p")[];
      /** Opt-in colours and dashes of the points, line and band (`lib/statQQLooks`). */
      qqLooks?: QQLooks;
      /** Opt-in legend names (`QQOpts.legend`, F-932). */
      qqLegend?: string[];
    }
  | {
      mode: "histogram";
      edges: number[];
      counts: number[];
      /** Several columns on shared edges (`statHistMulti.ts`): one translucent
       *  bar set each, `counts` being the first column's. Absent = one column. */
      series?: { label: string; counts: number[] }[];
      /** Stack the series on the shared bins (item 20), stamped on (`withStack`), never refetched. */
      stack?: boolean;
      /** With `stack`: each bin normalised to 100 % (stamped on too). */
      percent?: boolean;
      /** The series' bars side by side in each bin (`lib/statHistSide`), stamped on (`withSide`); never with `stack`. */
      side?: boolean;
      density: boolean;
      fit?: { x: number[]; pdf: number[]; dist: string };
      valueLabel: string;
      /** Rug ticks along X, one row per column (absent/null = none). */
      rug?: RugDraw | null;
      /** The series are the levels of a "group by" column: each one's raw values (item 20). */
      values?: number[][];
      /** Elided stretches of the count axis, several series only (`statBreakStamp`, `lib/statBreaks.breaksApply`). */
      yBreaks?: [number, number][];
      /** Group-split series: each one's colour level in the whole plot, so a facet panel keeps a level's colour (`statFacetLevels`). */
      colorLevels?: number[];
      /** The Stat inset's window over the axes (`StatInsetBox`); absent = the whole plot. */
      view?: StatView | null;
      /** The plot's own legend setting (`PlotView.showLegend`, stamped by the stage): false draws no series legend; absent = drawn. */
      showLegend?: boolean;
      /** The opt-in bins / height / cumulative line this draw was made with (`lib/statHistOpts`; `statHistOptDraw`), the Y title
       *  they give, the cumulative-percent line of each series (a right axis, 0 to 100) and the note under the plot. */
      histOpts?: HistOpts;
      yCaption?: string;
      cumulative?: { lines: number[][]; names: string[] };
      note?: string;
    }
  | CdfDraw
  | MarginalDraw
  | RidgelineDraw
  | SideViolinDraw
  | PairedDraw
  | LollipopDraw
  | ParetoDraw
  | {
      mode: "bar";
      data: BarChartData;
      valueLabel: string;
      groupLabel: string;
      /** false = clustered (grouped) bars side by side; true = one stacked
       *  bar per category, series drawn bottom-to-top. */
      stacked: boolean;
      /** Gates the per-bar `n=` captions (absent = shown). An empty category
       *  is a group whose every series has n=0 (`lib/groupAxis.padBarData`). */
      showN?: boolean;
      /** Draw the series legend (several series only): the plot's `showLegend`, stamped by the stage; the export takes the same flag. */
      showLegend?: boolean;
      /** The plot's notes and shapes its legend must not cover (`statBarLegendPlace`), in slot units; absent = none. */
      legendObjects?: LegendObject[];
      /** The plot's notes and shapes the layout reads the significance letters from, for the top margin they need (`statLetterRoom`); absent = none. */
      letterSrc?: LetterSource;
      /** The value axis's fixed range (an Origin layer's Y range), bars
       *  clipped to it; null/absent = autoscale (`statDrawMarks.barDomain`). */
      valueRange?: [number, number] | null;
      /** One per drawn category when threaded onto the axis (null/absent
       *  otherwise) — read only by the selection link, for the slot keys. */
      slots?: AxisSlot[] | null;
      selection?: StatSelectionMarks | null;
      selectedRows?: ReadonlySet<number> | null;
      /** P2.6 box 1: the error-bar kind and label options. */
      marks?: ResolvedStatMarks | null;
      /** Review finding 4: always null/absent — bar never nests (`useStatStage`'s
       *  `nestCol` is gated to box/violin/strip). Present only so `withNestLabel`'s
       *  union spread type-checks uniformly across every non-qq/histogram mode. */
      nestLabel?: string | null;
      /** P1.4 Color-by: each category's colour LEVEL (every series of it). */
      colorLevels?: (number | null)[] | null;
      comparisons?: ComparisonMarks | null;
      /** The Stat inset's window over the value axis (`StatInsetBox`); absent = the whole plot. */
      view?: StatView | null;
    }
  | {
      /** Points-only categorical plot (JMP_GAP J5 #3): same category slots
       *  as box, but no quartile/whisker glyph — just jittered points, plus
       *  an optional mean+-CI marker. Reuses `BoxStat` for its mean/sem/
       *  ci95/n/label (never the quartile/whisker fields). */
      mode: "strip";
      boxes: BoxStat[];
      points: BoxPointsGroup[];
      valueLabel: string;
      groupLabel: string;
    } & CategoryAxisMarks;

export type Rect = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Review finding 7: the SAME cap (`h * 0.45`, floored at `MARGIN.bottom`)
   *  `plotRect` sized this rect's own margin from — carried on the rect so
   *  the painter (`drawCategoryAxis`) computes the IDENTICAL capped layout
   *  rather than an uncapped one nothing else agrees with. Absent when
   *  `data` has no category axis at all (bottom is the plain margin). */
  maxBottom?: number;
  /** The text sizes this plot is drawn with (`lib/niceTicks.textSizes(w)`); absent = the legacy 10/11 px. */
  t?: TextSizes;
  canvasW?: number; // the canvas width `plotRect` was made for (a histogram wraps its note to it)
};

export function cssVar(name: string, fallback: string): string {
  if (typeof getComputedStyle !== "function") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** Compact numeric label: ≤4 sig figs, exponential outside [1e-3, 1e5). */
export function fmt(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(2);
  return Number(v.toPrecision(4)).toString();
}

/** The plot area of a `w` x `h` canvas. A categorical `data` sizes the bottom
 *  margin from its category axis (wrapped / rotated / two-tier labels need
 *  more than one line — `statRenderAxes.categoryAxisLayout`); pass the SAME
 *  draw the painter got so a click maps onto what was painted. */
export function plotRect(w: number, h: number, data: StatDrawData | null = null): Rect {
  const labels = axisLabelsOf(data);
  // Review finding 7: ONE cap, computed once and carried on the returned
  // rect (`maxBottom`) — `categoryAxisLayout` itself degrades the layout to
  // fit it (shorter wrap, then no rotation, then an outright clamp) instead
  // of this function clamping the NUMBER externally while the painter drew
  // an uncapped one nothing here agreed with.
  const bs = data?.bandScale && data.bandScale < 1 ? data.bandScale : 1; // an Origin page's band plan shrank this panel's bands: text and margins shrink with it
  const t0 = withAxisSizes(textSizes(w), data?.axes);
  const t = scaleText(t0, bs);
  const baseLeft = Math.round(leftMargin(t0) * bs), baseBottom = Math.round(numericBottom(t0) * bs);
  const maxBottom = Math.max(baseBottom, h * 0.45);
  const left0 = data?.mode === "lollipop" && data.horizontal ? lollipopLeft(data, w, baseLeft, t.tick)
    : data?.mode === "ridgeline" ? ridgelineLeft(data, w, baseLeft, t.tick) : baseLeft; // the row names need room
  const left = data?.bandDrop?.y ? 1 : left0; // the page's band plan dropped this panel's Y numbers and title: no room for them
  const pm = data?.mode === "pareto" ? paretoMargins(data, baseBottom, w - left, t) 
    : (data?.mode === "histogram" && data.cumulative && !data.stack && !data.side) || ((data?.mode === "box" || data?.mode === "violin") && data.right) ? { ...MARGIN, bottom: baseBottom, right: rightMargin(t) } : { ...MARGIN, bottom: baseBottom }; // the right axes, the table
  if (bs < 1 && pm.right === MARGIN.right) pm.right = Math.round(pm.right * bs); // a right axis keeps the room its (already scaled) text asks for
  const rectW = Math.max(1, w - left - pm.right - barLegendBand(data) - qqLegendBand(data, t, w)); // a bar legend with no free corner, and a Q-Q legend, stand right of the frame
  // The same pitch the painter's `slotPitch(rect, n)` computes from this rect.
  let bottom = labels.length
    ? categoryAxisLayout(labels, axisStyleOf(data), maxBottom, rectW / labels.length, t.tick).bottom
    : pm.bottom + (data?.mode === "histogram" ? noteBand(data.note, w, t) : 0); // a histogram's note sits under its X title
  if (data?.bandDrop?.x) bottom = 1; // likewise its X numbers and title: whatever a painter puts below the frame falls off the canvas
  const top0 = MARGIN.top + legendBand(data, rectW, t.legend) + (data?.mode === "histogram" ? legendRoom(data) : 0); // an Origin page's legend that goes outside the plot sits above the `n=` captions
  const top = top0 + letterRoom(data, h - top0 - bottom, t.tick, MARGIN.top); // a letter lifted over the frame needs the room above it
  return {
    x: left,
    y: top,
    w: rectW,
    h: Math.max(1, h - top - bottom),
    maxBottom,
    t,
    canvasW: w,
  };
}

/** The category axis's rotation as painted on a `w` x `h` canvas — the
 *  layout's OWN (`fit: "auto"` or the cap may have changed the option),
 *  or null when `data` has no category axis. Published on the canvas host
 *  as `data-axis-rotation` so the DOM (and an e2e run) can read it. */
export function paintedAxisRotation(w: number, h: number, data: StatDrawData | null): number | null {
  const labels = axisLabelsOf(data);
  if (!labels.length) return null;
  const rect = plotRect(w, h, data);
  return categoryAxisLayout(labels, axisStyleOf(data), rect.maxBottom, rect.w / labels.length, rect.t?.tick).rotation;
}

/** What one paint of a plot laid out: its plot rectangle, the canvas size in CSS px and the axes it drew (the notes layer's map). */
export interface StatPainted {
  rect: Rect;
  w: number;
  h: number;
  axes: Partial<Record<"x" | "y", DrawnAxis>>;
}

export function draw(canvas: HTMLCanvasElement, host: HTMLElement, data: StatDrawData | null): StatPainted | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null; // jsdom / headless — nothing to paint
  const W = host.clientWidth || 600;
  const H = host.clientHeight || 400;
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  forgetDrawnTexts(canvas);
  const rotation = paintedAxisRotation(W, H, data);
  if (host.dataset) {
    if (rotation === null) delete host.dataset.axisRotation;
    else host.dataset.axisRotation = String(rotation);
  }
  if (!data) return null;

  const ink = cssVar("--text", "#e6e6e6");
  const muted = cssVar("--text-dim", "#9aa");
  const rect = plotRect(W, H, data);
  ctx.strokeStyle = muted;
  ctx.lineWidth = 1;
  if (data.mode !== "marginal") strokeFrame(ctx, rect, data.axes?.frame); // it frames its own panels
  const { axes } = captureAxes(() =>
    paintWithAxes(data.axes, () => {
      paintMode(ctx, rect, data, ink, muted);
      if (data.axes) drawUncaptionedTitles(ctx, rect, data.mode, data.mode === "lollipop" && !!data.horizontal, ink);
    }),
  );
  if ((data.mode === "box" || data.mode === "violin") && data.panelNote) drawPanelNote(ctx, rect, data.panelNote, muted);
  if ("selection" in data && data.selection) drawSlotSelection(ctx, rect, data.selection, cssVar("--accent", ink));
  return { rect, w: W, h: H, axes };
}

function paintMode(ctx: CanvasRenderingContext2D, rect: Rect, data: StatDrawData, ink: string, muted: string) {
  if ((data.mode === "box" || data.mode === "violin") && data.right) drawRightValueAxis(ctx, rect, data.right, ink, muted); // F-967
  if (data.mode === "box") drawBoxesWithMarks(ctx, rect, data, ink, muted);
  else if (data.mode === "strip") drawStrip(ctx, rect, data, ink, muted);
  else if (data.mode === "violin") drawViolins(ctx, rect, data, ink, muted);
  else if (data.mode === "qq") drawQQ(ctx, rect, data, ink, muted);
  else if (data.mode === "bar") drawBar(ctx, rect, data, ink, muted);
  else if (data.mode === "cdf") drawCdf(ctx, rect, data, ink, muted);
  else if (data.mode === "marginal") drawMarginal(ctx, rect, data, ink, muted);
  else if (data.mode === "ridgeline") drawRidgeline(ctx, rect, data, ink, muted);
  else if (data.mode === "sideviolin") drawSideViolin(ctx, rect, data, ink, muted);
  else if (data.mode === "paired") drawPaired(ctx, rect, data, ink, muted);
  else if (data.mode === "lollipop") drawLollipop(ctx, rect, data, ink, muted);
  else if (data.mode === "pareto") drawPareto(ctx, rect, data, ink, muted);
  else drawHistogram(ctx, rect, data, ink, muted);
}

/** The plot's frame: all four sides, the sides Origin draws on an imported page, or (the page's "axis box" off) the left and the bottom only. */
function strokeFrame(ctx: CanvasRenderingContext2D, rect: Rect, frame: StatAxisView["frame"] | undefined) {
  if (frame === null || frame === undefined) return void ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w, rect.h);
  const sides: readonly string[] = frame === false ? ["left", "bottom"] : frame;
  const [x0, y0, x1, y1] = [rect.x + 0.5, rect.y + 0.5, rect.x + rect.w + 0.5, rect.y + rect.h + 0.5];
  ctx.beginPath();
  const corner = sides.includes("left") && sides.includes("bottom"); // joined at the corner, as the frame always was
  if (corner) {
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0, y1);
    ctx.lineTo(x1, y1);
  }
  const segs: [string, number[]][] = [["left", [x0, y0, x0, y1]], ["bottom", [x0, y1, x1, y1]], ["top", [x0, y0, x1, y0]], ["right", [x1, y0, x1, y1]]];
  for (const [s, [a, b, c, d]] of segs) {
    if (!sides.includes(s) || (corner && (s === "left" || s === "bottom"))) continue;
    ctx.moveTo(a, b);
    ctx.lineTo(c, d);
  }
  ctx.stroke();
}

/** The text sizes with the page's typed tick-label and title size laid over them (one pair for the plot). */
/** `t` at band scale `bs` (1 = as is): every size shrinks with the page, none under 6 px. */
function scaleText(t: TextSizes, bs: number): TextSizes {
  if (bs >= 1) return t;
  const f = (v: number) => Math.max(6, Math.round(v * bs));
  return { tick: f(t.tick), title: f(t.title), legend: f(t.legend), note: f(t.note) };
}

function withAxisSizes(t: TextSizes, axes: StatAxisView | null | undefined): TextSizes {
  if (!axes || (axes.tickPx === null && axes.titlePx === null)) return t;
  const tick = axes.tickPx ?? t.tick;
  return { ...t, tick, title: axes.titlePx ?? (axes.tickPx === null ? t.title : tick + 3), note: axes.tickPx === null ? t.note : Math.round(tick * 13 / 16) };
}

// ── Shared axes (also used by statRenderBox.ts / statRenderBar.ts): `statAxisDraw.ts` ──

export { drawNumericXAxis, drawValueAxis };

// ── Violin ───────────────────────────────────────────────────────────────────

export function drawViolins(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  d: Extract<StatDrawData, { mode: "violin" }>,
  ink: string,
  muted: string,
) {
  if (!d.violins.length) return;
  const m = drawMarks(d);
  const domain = d.view?.y ?? axisDomain("y", violinValueDomain(d, m), d.violins.flatMap((v) => v.x));
  drawValueAxis(ctx, rect, domain, d.valueLabel, ink, muted);
  const plan = slotPlan(d.slots, d.violins.map((v) => v.label));
  drawCategoryAxis(ctx, rect, plan.slots, axisTextOf(d, plan.labels), d.groupLabel, ink, muted, axisStyleOf(d));
  drawEmptySlotMarkers(ctx, rect, plan.slots, plan.empty, muted);
  if (d.showN !== false) drawSlotCounts(ctx, rect, plan, d.violins.map((v) => v.n), muted);

  const vy = valueY(rect, domain);
  const hollow = cssVar("--axes-bg", "#fff");
  const clipped = clipToView(ctx, rect, d.view);
  const looks = violinLooksOf(d, m);

  d.violins.forEach((v, i) => {
    const slot = plan.slots[plan.groupSlot[i]];
    const cx = rect.x + slot.cx * rect.w;
    const hw = slot.halfWidth * rect.w;
    const color = glyphColor(d.colorLevels, i);
    const outline = violinOutline(v.x, v.density);
    if (outline.length < 2) return;
    const wire = looks?.[i] ?? null;
    const vhw = wire ? (wire.width / 2) * (rect.w / plan.span) : hw;
    paintViolin(ctx, { outline, cx, hw: vhw, vy, color, ink, hollow, quartiles: v.quartiles, mean: d.boxes?.[i]?.mean ?? null, wire, scale: markScale(rect.w) });

    // P2.6 box 1: raw points over the violin (all / outliers only), then the
    // summary marker on top, as box / strip draw them.
    const pts = d.points?.[i];
    const b = d.boxes?.[i];
    if (pts && m.points !== "none") {
      drawJitteredPoints(ctx, pts, cx, hw, vy, color, m.jitterWidth, d.selectedRows, m.points, b);
    }
    if (b) drawSummaryMarker(ctx, cx, b, vy, ink, m);
  });
  if (clipped) ctx.restore();
  drawComparisons(ctx, rect, plan.slots, vy, d.comparisons, ink);
  drawPageMarks(ctx, rect, d, vy, domain, ink);
}

// Re-exported so `statRenderBox.ts` and the tests keep one import site.
export { drawCategoryAxis } from "./statRenderAxes";
export { drawCountLabel } from "./statRenderSlots";
