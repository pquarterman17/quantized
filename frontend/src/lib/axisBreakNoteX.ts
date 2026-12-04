// The cut-value note of a broken X axis (twin of `calc/figure_cut_note_x.py`): an x value strictly inside an elided stretch is
// drawn in the break's gap, not to scale, and the plot says so in the same sentence the broken Y axis uses
// (`lib/axisBreakCut.cutNote`). A row counts when some visible series is drawn there. Lazy with `lib/axisExtras.ts`.

import { cutNote } from "./axisBreakCut";
import type { AxisBreak } from "./axisBreaks";
import type { AxisExtrasContext } from "./axisBreakExtras";

export function xCutNote(ctx: AxisExtrasContext, breaks: readonly AxisBreak[]): string | null {
  const { data, series } = ctx.payload;
  const xs = data[0];
  const seen: number[] = [];
  for (let r = 0; r < xs.length; r++) {
    const x = xs[r];
    if (x == null || !Number.isFinite(x)) continue;
    let drawn = false;
    for (let s = 1; s < data.length && !drawn; s++) {
      const y = data[s][r];
      drawn = !ctx.hidden?.[s - 1] && !series[s - 1]?.overlay && y != null && Number.isFinite(y);
    }
    if (drawn) seen.push(x);
  }
  return cutNote(seen, breaks);
}
