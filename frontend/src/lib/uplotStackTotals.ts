// Total labels on a stack (plan item 24, Origin's Layer > Stack "show total"):
// a series flagged `stackTotal` that is also `stack` labels the running total
// at its top edge (the stack's sum up to and including it) at every row where
// it has a value, above the edge for a positive total and below it for a
// negative one. Put it on the TOP series of a stack to total the stack. Lazy
// with the other marks (`marksImpl`); the export is `calc/figure_stack_totals.py`
// and both follow the label rule below, pinned by `tests/fixtures/wire/plot_details.json`.
//
// * the label is the total to 6 significant figures, trailing zeros dropped;
// * 9 pt text, centred, 3 pt clear of the edge;
// * a horizontal-bar plot draws none (the export warns).

import type uPlot from "uplot";

import type { SeriesStyle } from "./seriesStyleTypes";
import { percentShare } from "./barKinds";
import { seriesStrokeColor } from "./uplotDropLines";
import { shown, stackSignedOf } from "./uplotStack";
import { figureFont } from "./figureFont";
import { plotRatio } from "./plotRatio";

export const STACK_TOTAL_PT = 9;
export const STACK_TOTAL_GAP_PT = 3;

type Col = readonly (number | null | undefined)[];
const fin = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** The label for a total. */
export const stackTotalLabel = (v: number): string => String(Number(v.toPrecision(6)));

/** One label: the row, the total and its text. */
export interface StackTotal { row: number; total: number; text: string }

/** The totals a flagged series labels: one per row where it has a value. `below` are the uPlot data
 *  columns of the stacked series under it (`uplotStack.stackedBelow`). Pure, for the export parity test. */
export function stackTotals(xs: Col, data: readonly Col[], col: number, below: readonly number[], signed = false): StackTotal[] {
  const out: StackTotal[] = [];
  for (let r = 0; r < xs.length; r++) {
    const y = data[col]?.[r];
    if (!fin(xs[r]) || !fin(y)) continue;
    let total = y;
    for (const c of below) {
      const v = data[c]?.[r];
      if (fin(v) && (!signed || (v < 0) === (y < 0))) total += v; // a signed stack: the edge's own side (`uplotStack.stackBase`)
    }
    out.push({ row: r, total, text: stackTotalLabel(total) });
  }
  return out;
}

/** The same-axis stacked columns under display series `i` (`uplotStack.stackedBelow`, by scale key). */
function below(styles: readonly (SeriesStyle | undefined)[], u: uPlot, i: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < i; j++) if (styles[j]?.stack && (u.series[j + 1]?.scale ?? "y") === (u.series[i + 1]?.scale ?? "y")) out.push(j + 1);
  return shown(u, out); // a curve hidden from the legend leaves the stack
}

/** Every stacked data column on the scale `key`. */
const stackedKeys = (styles: readonly (SeriesStyle | undefined)[], u: uPlot, key: string): number[] =>
  styles.flatMap((s, j) => (s?.stack && (u.series[j + 1]?.scale ?? "y") === key ? [j + 1] : [])).filter((c) => u.series[c]?.show !== false);

export function stackTotalPlugins(styles: readonly (SeriesStyle | undefined)[] | undefined): uPlot.Plugin[] {
  if (!styles?.some((s) => s?.stack && s.stackTotal && s.bars !== "horizontal")) return [];
  return [{
    hooks: {
      draw: (u: uPlot) => {
        const { ctx } = u;
        const { left, top, width, height } = u.bbox;
        const k = plotRatio(u);
        ctx.save();
        ctx.beginPath();
        // A 100 % stack's totals stand above its top edge, outside the plot, as in the export: its clip opens upward.
        const up = styles.some((o) => o?.stack && o.stackPercent) ? ((STACK_TOTAL_PT * 2 * 96) / 72) * k : 0;
        ctx.rect(left, top - up, width, height + up);
        ctx.clip();
        ctx.textAlign = "center";
        ctx.font = figureFont(((STACK_TOTAL_PT * 96) / 72) * k);
        styles.forEach((st, i) => {
          if (!st?.stack || !st.stackTotal || st.bars === "horizontal" || u.series[i + 1]?.show === false) return;
          const key = u.series[i + 1]?.scale ?? "y";
          ctx.fillStyle = seriesStrokeColor(u, i + 1);
          // A 100 % stack: the label sits at the share's edge and keeps the TRUE total (a share of nothing has no edge).
          const flagged = styles.some((o, j) => o?.stack && o.stackPercent && (u.series[j + 1]?.scale ?? "y") === key); // one flag makes the axis a share
          const share = flagged && (u.scales[key]?.distr as number | undefined) !== 3 ? stackedKeys(styles, u, key) : null;
          for (const t of stackTotals(u.data[0] as Col, u.data as unknown as Col[], i + 1, below(styles, u, i), stackSignedOf(st))) {
            const at = share ? percentShare(u.data as unknown as Col[], share, below(styles, u, i), i + 1, t.row)?.[1] : t.total;
            if (at == null) continue;
            ctx.textBaseline = t.total < 0 ? "top" : "bottom";
            const gap = ((STACK_TOTAL_GAP_PT * 96) / 72) * k * (t.total < 0 ? 1 : -1);
            ctx.fillText(t.text, u.valToPos(u.data[0][t.row] as number, "x", true), u.valToPos(at, key, true) + gap);
          }
        });
        ctx.restore();
      },
    },
  }];
}
