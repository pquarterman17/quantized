// Which region tools a plot carries (Region stats, Integrate, Peak/FWHM), decided in the LAZY tool chunk
// (lib/uplotToolPlugins.ts) so none of it is in the startup bundle.

import type uPlot from "uplot";

import type { PlotPayload } from "./plotdata";
import type { BuildOptsArgs, PlotTool } from "./uplotOpts";
import { statsPlugin } from "./uplotPointerTools";
import { fwhmPlugin, integratePlugin } from "./uplotRegionTools";

/** The active tool's plugin owns the drag and draws the committed result; under any other tool a draw-only
 *  one keeps the result on the plot. A min/max envelope is never measured: the full-row refetch rebuilds. */
export function regionPlugins(tool: PlotTool, h: BuildOptsArgs, drawn: PlotPayload, accent: string, soft: string, capture: string): uPlot.Plugin[] {
  const out: uPlot.Plugin[] = [];
  const full = !drawn.decimated;
  if (tool === "stats" && h.onStats && full) out.push(statsPlugin(h.onStats, accent, drawn.series, drawn.yShift, drawn.data));
  const integ = tool === "integ";
  if (integ || h.integral) out.push(integratePlugin(h.integral ?? null, accent, soft, integ ? { onIntegrate: full ? h.onIntegrate : undefined, interactive: true, drawn } : undefined));
  const peak = tool === "fwhm";
  if (peak || h.fwhmResult) out.push(fwhmPlugin(h.fwhmResult ?? null, accent, capture, { onFwhm: peak && full ? h.onFwhm : undefined, interactive: peak, drawn, plotted: h.plotted }));
  return out;
}
