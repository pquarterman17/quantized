// The Axis dialog's per-axis extras on the interactive canvas (figures-audit
// #6) -- the screen half of `calc/axis_extras.py`, so screen and export
// agree. Each lives on the axis' `AxisFormat` (see that type): `divide`
// (labels show value ÷ factor, "×factor" at the axis end), `minor` (minor
// ticks between majors), `ticks` (in/out/both), `size` (tick-label pt) and
// `base: "e"` (Origin's "Ln" scale on a log axis) and `breaks` (a broken
// linear Y / Y2 axis -- `lib/axisBreakExtras.ts`).
//
// `applyAxisExtras` edits the uPlot axes `uplotOpts.buildOpts` built and
// returns a draw plugin for what uPlot cannot draw itself (inward and minor
// ticks, the factor text), or null when no axis carries an extra -- so a
// plain plot is byte-for-byte the uPlot config it always was.
//
// Loaded on demand through `lib/axisExtrasHook.ts` (eager bundle budget).

import type uPlot from "uplot";

import { divideFont, divideLabelSpot, reserveDivideBand, topAxisLift, type AxisSide } from "./axisDivideLabel";
import { activeBreaks, applyAxisBreaks, drawBreakMarks, insideBreak, xBreakRefusal, type AxisExtrasContext } from "./axisBreakExtras";
import { readBreakLook } from "./axisBreakLook";
import { drawLineCutNote, lineCutNote, reserveNoteBand } from "./axisBreakNote";
import { xCutNote } from "./axisBreakNoteX";
import type { AxisBreak } from "./axisBreaks";
import { applyAxisLook, drawMinorGrid, drawSpine, lookFormat, topAxis, type AxisLook } from "./axisStyleExtras";
import { applyScaleExtras, applyTickExtras, drawCross, keepEveryLabel, type CrossLook } from "./axisScaleExtras";
import { sup, timesTen } from "./autoTickValues";
import { anchorSplits } from "./axisAnchorTicks";
import { applyLabelsToAxis, drawLabels, drawSpecialGrid, labelPlan, type LabelPlan } from "./axisLabelsDraw";
import { cleanLines, type SpecialTick } from "./axisLines";
import { applyLinesToAxis, drawLines, linesPlan, minorValues, oppositeAxis, type LinesPlan } from "./axisLinesDraw";
import { equalAspectPlugin } from "./axisEqualAspect";
import { hiddenFrameSides, limitFrame } from "./axisFrameSides";
import { labelFmt } from "./labelColumn";
import { hasNumberLook, numberLookValues } from "./tickFormats";
import { axisTimeOf } from "./axisTimeOf";
import { fitDateAxis } from "./dateLabelAxis";
import { timePatternValues } from "./timeTickLabels";
import type { RawPixelPlugin } from "./uplotPointer";
import { hasAxisExtras, type AxisFormat, type AxisScale } from "./types";
import { rememberTicks } from "./noteFace";
import type { Box } from "./noteKeepInFrame";

// Gap audit 4 G11: the Y3+ axis builder rides this chunk (lib/axisExtrasHook.ts).
export { pushExtraYAxes } from "./uplotMultiY";
import { clockXAxis } from "./clockTicks";
import { plotRatio } from "./plotRatio";
export { clockXAxis }; // the `clock` X tick mode rides this chunk

type TickValues = NonNullable<uPlot.Axis["values"]>;
type ValuesFn = Extract<TickValues, (...args: never[]) => unknown>;


/** "×10⁻³" for a power of ten, else "×2.5" -- `divide_offset_text`'s twin. */
export function divideLabel(divide: number): string {
  const exp = Math.log10(Math.abs(divide));
  return divide > 0 && Math.abs(exp - Math.round(exp)) < 1e-9 ? timesTen(Math.round(exp)) : `×${divide}`;
}

/** Majors at whole powers of e inside [min, max] (an "Ln" axis). */
export function lnSplits(min: number, max: number): number[] {
  if (!(min > 0) || !(max > min)) return [];
  const out: number[] = [];
  for (let k = Math.ceil(Math.log(min) - 1e-9); k <= Math.floor(Math.log(max) + 1e-9); k++) out.push(Math.exp(k));
  return out;
}

const lnValues: ValuesFn = (_u, splits) => splits.map((v) => (v > 0 ? `e${sup(Math.round(Math.log(v)))}` : ""));

function divided(values: TickValues | undefined, d: number): TickValues {
  if (typeof values !== "function") return (_u, splits) => splits.map((v) => (v == null ? null : String(Number((v / d).toPrecision(12)))));
  const inner = values as ValuesFn;
  // The increment stays the ORIGINAL one: matplotlib's formatter floors its
  // digits from the undivided tick locations too (calc/axis_extras.py).
  return (u, splits, axisIdx, space, incr) => inner(u, splits.map((v) => v / d), axisIdx, space, incr);
}

/** Wrap the numeric labels in `prefix` / `suffix` (blank labels stay blank). */
function affixed(values: TickValues | undefined, prefix: string, suffix: string): TickValues {
  const wrap = (l: string | number | null): string | number | null => (l == null || l === "" ? l : `${prefix}${l}${suffix}`);
  if (typeof values !== "function") return (_u, splits) => splits.map((v) => (v == null ? null : wrap(String(v))));
  const inner = values as ValuesFn;
  return (u, splits, axisIdx, space, incr) => inner(u, splits, axisIdx, space, incr).map(wrap);
}

interface Extra {
  idx: number;
  fmt: AxisFormat;
  scale: string;
  /** The breaks this axis draws (null on x, off a linear scale, inherited). */
  breaks: readonly AxisBreak[] | null;
  /** Draw the break's diagonal marks (false on an inner x-break panel). */
  marks: boolean;
  /** Gap #5's axis look (offset, minor grid), or null (lib/axisStyleExtras.ts). */
  look: AxisLook | null;
  /** G17: the axis drawn across the other axis, or null (lib/axisScaleExtras.ts). */
  cross: CrossLook | null;
  /** Item 54: the axis line, tick look and opposite side drawn here, or null (lib/axisLinesDraw.ts). */
  pen: LinesPlan | null;
  /** Item 54: tick labels drawn here (colour, font, hidden, turned Y), or null; and the typed ticks with a look of their own. */
  labels: LabelPlan | null;
  special: readonly SpecialTick[];
  /** The Y break's cut-value note (`lib/axisBreakNote.ts`), or null. */
  note: string | null;
}

/** Apply each axis' extras to `axes` (index-aligned with `fmts`/`scales`)
 *  and return the draw plugin, or null when there is nothing to draw. `ctx`
 *  (the scales and payload `buildOpts` is assembling) is what an axis BREAK
 *  needs; without it breaks are skipped and every other extra still applies. */
export function applyAxisExtras(
  axes: uPlot.Axis[],
  fmts: readonly (AxisFormat | null | undefined)[],
  scales: readonly AxisScale[],
  ink: string,
  ctx?: AxisExtrasContext,
): uPlot.Plugin | null {
  const extras: Extra[] = [];
  const xBand = ctx?.turned ? axes[0]?.size : undefined; // a turned top axis is a side axis: measured, like X's own
  // The axis on the right, if the plot has one: Y2's format (an inherited one has no line of its own), or null for a Y3+,
  // whose line is its own. Asked here, before a mirrored Y axis (`oppositeAxis`) stands there too: it has no say in the box.
  const right = Number(axes[2]?.side) === 1 ? (axes[2].scale === "y2" && fmts[2] ? lookFormat(fmts[2], 2, ctx) : null) : undefined;
  axes.forEach((axis, idx) => {
    const src = ctx && idx < 2 ? ctx.payload.labelSrc : undefined;
    const fmt = src && fmts[idx]?.labelFrom ? labelFmt(fmts[idx]!, src, idx) : fmts[idx]; // P29: ticks from a label column
    const tp = ctx ? axisTimeOf(ctx.payload, axis.scale, idx === 0) : [];
    if (idx >= 1 && fmt?.mode === "clock") { const c = clockXAxis(fmt, scales[idx] ?? "linear", ctx?.steps[idx], 12, true); if (c) { axis.values = c.values; if (c.splits) axis.splits = c.splits; } } // a time-of-day Y1, Y2 or Y3+
    if (tp[1] && fmt && /^(date|time|datetime|clock)$/.test(fmt.mode)) axis.values = timePatternValues(tp[0] === "clock" ? "time" : "date", String(tp[1])); // the column's own pattern
    if (!fmt || !hasAxisExtras(fmt)) return;
    const own = lookFormat(fmt, idx, ctx);
    // G17: log2 and probability scales (a probit axis draws as "probit").
    const scale = applyScaleExtras(axis, idx, own, scales[idx] ?? "linear", ctx);
    if (fmt.base === "e" && scale === "log") {
      axis.splits = (_u, _i, min, max) => lnSplits(min, max);
      axis.values = lnValues;
      axis.filter = keepEveryLabel; // uPlot's own log filter would blank some powers of e
    }
    if (hasNumberLook(fmt) && !fmt.prob) axis.values = numberLookValues(fmt); // thousands, percent, a pattern: before divide-by, so those wrap it
    // Before divide-by, so the divided labels wrap the break's own formatter.
    const breaks = activeBreaks(idx, fmt.breaks, scale, ctx, idx === 0 && fmt.breakLook?.one === true);
    if (breaks && ctx) applyAxisBreaks(axis, idx, breaks, ctx, readBreakLook(fmt.breakLook, breaks).rows);
    if (fmt.divide && fmt.divide > 0 && fmt.divide !== 1) axis.values = divided(axis.values, fmt.divide);
    // After divide-by and before custom labels: the number carries the affix, a typed label stays literal.
    if (fmt.prefix || fmt.suffix) axis.values = affixed(axis.values, fmt.prefix ?? "", fmt.suffix ?? "");
    if (fmt.size && fmt.size > 0 && typeof axis.font === "string") {
      axis.font = axis.font.replace(/[\d.]+px/, `${Math.round((fmt.size * 96) / 72)}px`);
    }
    if (fmt.ticks === "in") axis.ticks = { ...axis.ticks, show: false };
    // After divide-by: custom labels replace the divided numbers, and a
    // crossing axis draws whatever labels the axis ends up with.
    if (fmt.anchor !== undefined && scale === "linear" && !fmt.custom && !breaks) anchorSplits(axis, fmt.anchor); // item 24
    const cross = applyTickExtras(axis, own, scale, (v) => !!breaks && insideBreak(v, breaks));
    // An axis that crosses the other keeps its own look. The opposite side needs a free side: not under a top axis,
    // not beside Y2, not on a moved axis.
    const freeSide = idx === 0 ? !fmt.top : idx === 1 && !axes.some((a) => (a.side as number) === 1);
    const pen = cross ? null : linesPlan(own.lines, own.ticks, freeSide && !own.offset, !!ctx?.box);
    if (pen) applyLinesToAxis(axis, pen);
    // Labels drawn here turn themselves: uPlot's own rotation (bottom X only) is left off.
    const labels = cross ? null : labelPlan(own.lines, own.rotate, idx, !!pen?.opposite?.labels);
    const look = applyAxisLook(axis, idx, { ...own, ...(cross ? { offset: undefined } : {}), ...(labels ? { rotate: undefined } : {}) }, scale, ink, ctx);
    if (labels) applyLabelsToAxis(axis, labels, idx, (idx === 0) !== !!ctx?.turned);
    // A value drawn inside a Y break's elided stretch is named once, over the outer Y axis (`lib/axisBreakNote.ts`).
    const refused = !breaks && idx === 0 && fmt.breakLook?.one === true && fmt.breaks?.length ? xBreakRefusal(scale, ctx) : null; // asked for, not drawn: say why
    const note = breaks && ctx && idx < 3 && ctx.breakMarks !== false ? (idx ? lineCutNote(ctx.cutParts ?? [ctx], breaks, idx === 2 ? 1 : 0) : xCutNote(ctx, breaks)) : refused ? `X break not drawn: ${refused}.` : null;
    extras.push({ idx, fmt, scale, breaks, marks: ctx?.breakMarks !== false, look, cross, pen, labels, special: cross ? [] : cleanLines(own.lines)?.special ?? [], note });
  });
  // Readable labels on a date axis (lib/dateLabelFit.ts): after every other extra has settled the labels.
  axes.forEach((axis, idx) => {
    const fmt = fmts[idx];
    if (!fmt || !/^(date|time|datetime)$/.test(fmt.mode)) return;
    const pattern = ctx ? axisTimeOf(ctx.payload, axis.scale, idx === 0)[1] : undefined;
    fitDateAxis(axis, idx !== 0, !pattern && !fmt.custom && !hasNumberLook(fmt), fmt.mode as "date");
  });
  // Gap #5: a top X axis showing a transform of X (pushed last, so x/y/y2
  // keep their indices).
  for (const e of extras) {
    const mirror = e.pen && oppositeAxis(axes[e.idx], e.idx, e.pen, !!e.labels);
    if (mirror) axes.push(mirror);
  }
  if (typeof ctx?.box === "object") limitFrame(ctx.box, hiddenFrameSides(fmts[0], fmts[1], right));
  const top = fmts[0]?.top;
  if (top && axes[0]) axes.push({ ...topAxis(top, axes[0]), ...(xBand ? { size: xBand } : {}) });
  const base = extras.length ? axisExtrasPlugin(extras, ink) : null;
  // Plan item 24: 1 X unit = 1 Y unit, on linear X and Y only (`lib/axisEqualAspect.ts`).
  if (!fmts[1]?.equal || scales[0] !== "linear" || scales[1] !== "linear") return base;
  const eq = equalAspectPlugin();
  return base ? { ...base, hooks: { ...base.hooks, ...eq.hooks } } : eq;
}

/** `rawPixels`: everything here stands on the axis' own canvas side (`axis.side`, `u.bbox`), so a turned plot (X and Y exchanged)
 *  must hand it the plot itself. Through the upright view the X ticks, line and factor were drawn on the Y axis (F-1547). */
function axisExtrasPlugin(extras: readonly Extra[], ink: string): RawPixelPlugin {
  const dividedAxes = extras.filter((e) => e.fmt.divide && e.fmt.divide > 0 && e.fmt.divide !== 1 && e.fmt.divideMark !== false).map((e) => e.idx);
  return {
    rawPixels: true,
    // A band above the frame for a Y / Y2 factor, so it is never clipped.
    ...(dividedAxes.length || extras.some((e) => e.note)
      ? { opts: (_u: uPlot, o: uPlot.Options) => { const r = dividedAxes.length ? reserveDivideBand(o, dividedAxes) : o; const n = extras.filter((e) => e.note).length; return n ? reserveNoteBand(r, n) : r; } }
      : {}),
    hooks: {
      // Minor grid lines go under the series, as uPlot's own grid does.
      drawAxes: (u: uPlot) => {
        for (const { idx, look, special } of extras) {
          const axis = u.axes[idx] as uPlot.Axis & { _splits?: number[] };
          const side: number = axis.side ?? (idx === 0 ? 2 : 3);
          if (special.some((s) => s.grid)) drawSpecialGrid(u, idx, axis.scale ?? (idx === 0 ? "x" : "y"), side === 0 || side === 2, special);
          if (!look?.minorGrid) continue;
          const majors = (axis._splits ?? []).filter((v) => Number.isFinite(v));
          drawMinorGrid(u, axis.scale ?? (idx === 0 ? "x" : "y"), side === 0 || side === 2, majors, look.minorGrid);
        }
      },
      draw: (u: uPlot) => {
        const { ctx } = u;
        const pr = plotRatio(u);
        const { left, top, width, height } = u.bbox;
        ctx.save();
        ctx.strokeStyle = ink;
        ctx.fillStyle = ink;
        ctx.lineWidth = pr;
        for (const { idx, fmt, scale, breaks, marks, look, cross, pen, labels, special, note } of extras) {
          if (cross) drawCross(u, idx, cross, ink);
          const axis = u.axes[idx] as uPlot.Axis & { _splits?: number[] };
          const key = axis.scale ?? (idx === 0 ? "x" : "y");
          // uPlot's Side enum as plain numbers: 0 top, 1 right, 2 bottom, 3 left.
          const side: number = axis.side ?? (idx === 0 ? 2 : 3);
          const horizontal = side === 0 || side === 2;
          const inward = side === 2 || side === 1 ? -1 : 1;
          // An offset axis (gap #5) sits `look.offset` css px outside the frame.
          const off = (look?.offset ?? 0) * pr;
          const edge = (side === 2 ? top + height : side === 3 ? left : side === 1 ? left + width : top) - inward * off;
          const tickBoxes: Box[] = [];
          // a tick stands only where the scale does: a split or a minor stretch past its end ran on to the canvas edge, which hid it until a note's room below the plot showed it
          const sc = u.scales?.[key]; // a stand-in plot may have no scales
          const off0 = (v: number): boolean => sc?.min != null && sc.max != null && (v < Math.min(sc.min, sc.max) - 1e-9 * Math.abs(sc.max - sc.min) || v > Math.max(sc.min, sc.max) + 1e-9 * Math.abs(sc.max - sc.min));
          const tick = (v: number, len: number, dir: number) => {
            const p = u.valToPos(v, key, true);
            if (!Number.isFinite(p) || off0(v) || p < (horizontal ? left : top) - 1 || p > (horizontal ? left + width : top + height) + 1) return; // on the axis, never past the plot's own ends
            const q = edge + dir * len * pr;
            tickBoxes.push(horizontal ? { left: p, top: Math.min(edge, q), width: 1, height: Math.abs(q - edge) } : { left: Math.min(edge, q), top: p, width: Math.abs(q - edge), height: 1 });
            ctx.beginPath();
            if (horizontal) {
              ctx.moveTo(p, edge);
              ctx.lineTo(p, edge + dir * len * pr);
            } else {
              ctx.moveTo(edge, p);
              ctx.lineTo(edge + dir * len * pr, p);
            }
            ctx.stroke();
          };
          const majors = (axis._splits ?? []).filter((v) => Number.isFinite(v));
          const wantIn = !cross && !pen && (fmt.ticks === "in" || fmt.ticks === "both");
          const wantOut = fmt.ticks !== "in";
          if (wantIn) for (const v of majors) tick(v, 6, inward);
          rememberTicks(u, `${key}:in`, tickBoxes); // where the notes can be crossed by them (lib/noteFace.ts)
          if (off && look) {
            // uPlot's own ticks are hidden on an offset axis: redraw them here (a styled axis, below, its own).
            if (!pen || pen.show === undefined) drawSpine(u, horizontal, edge, ink);
            ctx.strokeStyle = look.tickStroke;
            if (wantOut && !pen) for (const v of majors) tick(v, 10, -inward);
            ctx.strokeStyle = ink;
          }
          if (pen) {
            const count = fmt.minor && scale === "linear" ? fmt.minor : 0;
            drawLines(u, pen, ink, { key, horizontal, inward, edge, special, majors, minors: minorValues(majors, count, (v) => off0(v) || (!!breaks && insideBreak(v, breaks))) });
            ctx.strokeStyle = ink;
            ctx.lineWidth = pr;
          }
          if (labels) {
            // uPlot places labels from the axis' own position (not an offset one) by ticks plus gap, offset included.
            const tickSize = axis.ticks?.show === false ? 0 : axis.ticks?.size ?? 10;
            drawLabels(u, idx, labels, { key, horizontal, inward, edge: edge + inward * off, offset: tickSize + (axis.gap ?? 5) }, ink);
            ctx.fillStyle = ink;
          }
          if (!cross && !pen && fmt.minor && fmt.minor > 0 && scale === "linear" && majors.length > 1) {
            const step = (majors[1] - majors[0]) / (fmt.minor + 1);
            const lo = majors[0] - step * fmt.minor;
            for (let v = lo; v <= majors[majors.length - 1] + step * fmt.minor; v += step) {
              if (majors.some((m) => Math.abs(m - v) < step / 2)) continue;
              if (off0(v) || (breaks && insideBreak(v, breaks))) continue; // no tick outside the scale, none in the elided stretch
              if (wantIn) tick(v, 3, inward);
              if (wantOut) tick(v, 3, -inward);
            }
          }
          if (breaks && marks) drawBreakMarks(u, key, edge, breaks, pr, horizontal);
          if (note) drawLineCutNote(u, note, ink, idx === 0 ? extras.filter((e) => e.idx && e.note).length : idx === 2 && extras.some((e) => e.idx === 1 && e.note) ? 1 : 0);
          if (fmt.divide && fmt.divide > 0 && fmt.divide !== 1 && fmt.divideMark !== false && labels?.show !== false) {
            // Outside the frame, where the export's offset text sits, in the
            // axis' own tick font (lib/axisDivideLabel.ts): inside the corner
            // it was small and under the legend.
            const f = divideFont(axis.font, pr);
            const at = divideLabelSpot(side as AxisSide, { left, top, width, height }, pr, f.px, topAxisLift(u, pr));
            ctx.font = f.font;
            ctx.textAlign = at.align;
            ctx.textBaseline = at.baseline;
            ctx.fillText(divideLabel(fmt.divide), at.x, at.y);
            Object.assign(axis, { _qzDivided: true }); // (lib/plotWords: a legend stands clear of it)
          }
        }
        ctx.restore();
      },
    },
  };
}
