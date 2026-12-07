// The date flags a one-curve panel of a split payload (`splitPayload`) keeps: X as the whole plot reads it, and the Y of the
// axis its curve rode (Y1 as `yIsDate`, Y2 as `yTimes[2]`; a panel draws its curve on its own left Y). So a date column in a
// stacked panel gets the same ticks and title rule as the single plot.

import { axisTimeOf } from "./axisTimeOf";
import type { PlotPayload } from "./plotdata";

export function panelTimeFlags(p: PlotPayload, axis: number | undefined): Pick<PlotPayload, "xIsDate" | "xTimePattern" | "yIsDate" | "yTimePattern"> {
  const [is, pattern] = axisTimeOf(p, axis ? `y${axis + 1}` : "y", false);
  return {
    ...(p.xIsDate ? { xIsDate: p.xIsDate } : {}),
    ...(p.xTimePattern ? { xTimePattern: p.xTimePattern } : {}),
    ...(is ? { yIsDate: is } : {}),
    ...(pattern ? { yTimePattern: pattern } : {}),
  };
}
