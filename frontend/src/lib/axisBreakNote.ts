// The cut-value note of a LINE plot's broken Y axis, on the canvas (lazy: loaded with `lib/axisExtras.ts`).
//
// A plotted value strictly inside an elided stretch of a Y break is drawn in the break's gap, not to scale. The
// plot says so in one line over its top-left corner, and the export prints the same sentence as a footnote
// (`calc/figure_cut_note.py`, pinned by `tests/fixtures/wire/line_value_cut.json`). Both ask the ONE predicate
// (`cutNote`, twin of `calc/axis_break_cut.py`) about the same values: every drawn series point and every
// error-bar end on the primary Y axis. Nothing is moved or hidden. An analysis overlay counts only when no data
// series shares the axis, as it does for the break's own gap and range (`lib/overlayAutoscale.ts`). A bar end
// counts only where it differs from its own point (a half with no magnitude adds nothing).

import type uPlot from "uplot";

import { cutNote } from "./axisBreakCut";
import { topAxisLift } from "./axisDivideLabel";
import type { AxisBreak } from "./axisBreaks";
import type { ErrorSpan } from "./errorbars";
import { offAutoscale } from "./overlayAutoscale";
import type { SeriesStyle } from "./seriesStyleTypes";
import { stackBase, stackedBelow, stackSignedOf } from "./uplotStack";
import { canvasToView, isUprightView } from "./uplotTurnView";
import { figureFont } from "./figureFont";
import { plotRatio } from "./plotRatio";

/** One plotted panel (the whole plot, or one panel of an x-break row): what the note reads. */
export interface CutPart {
  payload: { data: ArrayLike<ArrayLike<number | null | undefined>>; series: readonly { axis?: number; overlay?: boolean; band?: number }[] };
  hidden?: readonly boolean[];
  /** The series styles (display order): a stacked series is read at its running total, as the export draws it. */
  styles?: readonly (SeriesStyle | undefined)[];
  errorBars?: Map<number, (number | null)[]>;
  errorSpans?: Map<number, ErrorSpan[]>;
}

const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** Said before the sentence of a break on the secondary Y axis (`calc/figure_cut_note.Y2_NOTE_PREFIX`). */
export const Y2_NOTE_PREFIX = "Y2 axis: ";

/** The plotted values of Y axis `on` (0 primary, 1 secondary) the note is about (points, then bar ends). A stacked
 *  series counts at its running total on its own axis (`calc/figure_bars.stacked_series`), bar ends hung from it. */
export function lineCutValues(parts: readonly CutPart[], on: 0 | 1 = 0): number[] {
  const series = parts.flatMap((p) => p.payload.series);
  const hidden = parts.flatMap((p) => p.payload.series.map((_s, i) => !!p.hidden?.[i]));
  const off = offAutoscale(series, hidden);
  const out: number[] = [];
  let base = 0;
  for (const p of parts) {
    const xs = p.payload.data[0];
    const axes = p.payload.series.map((s) => s.axis);
    p.payload.series.forEach((s, i) => {
      if ((s.axis ?? 0) !== on || hidden[base + i]) return;
      const raw = p.payload.data[i + 1] ?? [];
      const below = stackedBelow(p.styles, axes, i);
      const cols = below.length ? Array.from(p.payload.data, (c) => Array.from(c)) : [];
      const ys = below.length ? Array.from(raw, (v, r) => (ok(v) ? stackBase(cols, below, r, stackSignedOf(p.styles?.[i]) ? v : undefined) + v : null)) : raw;
      if (!off[base + i]) for (let r = 0; r < ys.length; r++) if (ok(ys[r]) && ok(xs[r])) out.push(ys[r] as number);
      const legacy = p.errorBars?.get(i + 1);
      const spans: ErrorSpan[] = p.errorSpans?.get(i + 1) ?? (legacy ? [{ axis: "y", plus: legacy, minus: legacy }] : []);
      for (const span of spans) {
        if (span.axis !== "y") continue;
        for (let r = 0; r < ys.length; r++) {
          const y = ys[r];
          if (!ok(y) || !ok(xs[r])) continue;
          for (const e of [y + (span.plus[r] ?? NaN), y - (span.minus[r] ?? NaN)]) if (Number.isFinite(e) && e !== y) out.push(e);
        }
      }
    });
    base += p.payload.series.length;
  }
  return out;
}

/** The note for `parts` under `breaks`, or null when no value lies inside one. */
export function lineCutNote(parts: readonly CutPart[], breaks: readonly AxisBreak[], on: 0 | 1 = 0): string | null {
  const note = cutNote(lineCutValues(parts, on), breaks);
  return note && on === 1 ? Y2_NOTE_PREFIX + note : note;
}

/** The top band the note needs above the frame (CSS px): uPlot's `opts` plugin hook body. */
export function reserveNoteBand(opts: uPlot.Options, lines = 1): uPlot.Options {
  const pad = opts.padding ?? [null, null, null, null];
  return { ...opts, padding: [Math.max(typeof pad[0] === "number" ? pad[0] : 0, 22 + 13 * (lines - 1)), pad[1], pad[2], pad[3]] };
}

/** Draw the note over the plot's top-left corner, in the band `reserveNoteBand` kept (`line` 1 is one line higher). On a
 *  turned plot the hook draws through the upright view, whose "top-left" is the canvas' bottom-right (the note ran off
 *  the canvas: "5 plo"): the anchor is the same CANVAS pixel, placed through the view. */
export function drawLineCutNote(u: uPlot, note: string, ink: string, line = 0): void {
  const { ctx } = u;
  const pr = plotRatio(u);
  ctx.save();
  ctx.font = figureFont(Math.round(10.5 * pr), "italic ");
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.75;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  // Above a top axis (a top X axis, or the opposite side's labels) as well: the band it keeps is the axis', not the note's.
  const y = u.bbox.top - topAxisLift(u, pr) - (6 + 13 * line) * pr;
  if (isUprightView(u)) {
    const at = canvasToView(u, u.bbox.left, y); // the view's bbox keeps the plot's own left and top
    ctx.fillText(note, at.x, at.y);
  } else ctx.fillText(note, u.bbox.left, y);
  ctx.restore();
}
