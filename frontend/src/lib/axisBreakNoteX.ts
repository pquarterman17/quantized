// The cut-value note of a broken X axis (twin of `calc/figure_cut_note_x.py`): an x value strictly inside an elided stretch is
// drawn in the break's gap, not to scale, and the plot says so in the same sentence the broken Y axis uses
// (`lib/axisBreakCut.cutNote`). A row counts when some visible series is drawn there. Lazy with `lib/axisExtras.ts`.

import { cutNote } from "./axisBreakCut";
import type { AxisBreak } from "./axisBreaks";
import { drawnXs, type AxisExtrasContext } from "./axisBreakExtras";

export function xCutNote(ctx: AxisExtrasContext, breaks: readonly AxisBreak[]): string | null {
  return cutNote(drawnXs(ctx), breaks);
}
