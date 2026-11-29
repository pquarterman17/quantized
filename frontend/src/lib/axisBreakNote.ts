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
import type { AxisBreak } from "./axisBreaks";
import type { ErrorSpan } from "./errorbars";
import { offAutoscale } from "./overlayAutoscale";

/** One plotted panel (the whole plot, or one panel of an x-break row): what the note reads. */
export interface CutPart {
  payload: { data: ArrayLike<ArrayLike<number | null | undefined>>; series: readonly { axis?: number; overlay?: boolean; band?: number }[] };
  hidden?: readonly boolean[];
  errorBars?: Map<number, (number | null)[]>;
  errorSpans?: Map<number, ErrorSpan[]>;
}

const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** The plotted values of the primary Y axis the note is about (points, then bar ends). */
export function lineCutValues(parts: readonly CutPart[]): number[] {
  const series = parts.flatMap((p) => p.payload.series);
  const hidden = parts.flatMap((p) => p.payload.series.map((_s, i) => !!p.hidden?.[i]));
  const off = offAutoscale(series, hidden);
  const out: number[] = [];
  let base = 0;
  for (const p of parts) {
    const xs = p.payload.data[0];
    p.payload.series.forEach((s, i) => {
      if ((s.axis ?? 0) !== 0 || hidden[base + i]) return;
      const ys = p.payload.data[i + 1] ?? [];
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
export const lineCutNote = (parts: readonly CutPart[], breaks: readonly AxisBreak[]): string | null => cutNote(lineCutValues(parts), breaks);

/** The top band the note needs above the frame (CSS px): uPlot's `opts` plugin hook body. */
export function reserveNoteBand(opts: uPlot.Options): uPlot.Options {
  const pad = opts.padding ?? [null, null, null, null];
  return { ...opts, padding: [Math.max(typeof pad[0] === "number" ? pad[0] : 0, 22), pad[1], pad[2], pad[3]] };
}

/** Draw the note over the plot's top-left corner, in the band `reserveNoteBand` kept. */
export function drawLineCutNote(u: uPlot, note: string, ink: string): void {
  const { ctx } = u;
  const pr = devicePixelRatio || 1;
  ctx.save();
  ctx.font = `italic ${Math.round(10.5 * pr)}px sans-serif`;
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.75;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(note, u.bbox.left, u.bbox.top - 6 * pr);
  ctx.restore();
}
