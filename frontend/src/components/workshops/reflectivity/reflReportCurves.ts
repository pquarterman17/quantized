// The fit's curves as the REPORT draws them: in the app's depth convention (lib/reflDepth.ts) and with each cross section's look
// (colour of its data set, mark and line of its spin: lib/reflDataSets.ts), so a report figure reads like the plots. Pure.

import { resolveToHex } from "../../../lib/color";
import { crossLook, type Spin } from "../../../lib/reflDataSets";
import { displayCurves } from "../../../lib/reflDepth";
import { seriesColor } from "../../../lib/seriesStyleCycle";
import { dataSetsOf, setColourIndex, setOfCurve } from "../reflworkspace/reflWsSets";
import type { SavedChannelCurve, SavedCurves } from "./reflFitRecord";

/** How a report figure draws one measured curve and its fit (`calc/report_emit_refl_figures.py` reads it as `look`). */
export interface ReportLook {
  color: string | null;
  shape: "circle" | "triangle" | "downtriangle";
  hollow: boolean;
  width: number;
  dash: number[];
}

export type ReportCurves = Omit<SavedCurves, "channels"> & { channels: (SavedChannelCurve & { look: ReportLook })[] };

export function reportCurves(stored: SavedCurves): ReportCurves {
  const curves = displayCurves(stored);
  const sets = dataSetsOf(curves.channels.map((c) => ({ set: c.set ?? "S1", label: c.label, spin: c.spin as Spin })));
  return {
    ...curves,
    channels: curves.channels.map((c, i) => {
      const look = crossLook(c.spin as Spin);
      const colour = resolveToHex(seriesColor(setColourIndex(setOfCurve(sets, i))));
      return { ...c, look: { color: colour, shape: look.shape, hollow: look.hollow, width: look.width, dash: look.dash } };
    }),
  };
}
