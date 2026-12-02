// An INSET layer's x axis (F-308). Origin draws the inset's tick labels and its x title (`xb.show` = 1 on every
// inset of SOP_meas, the axis-title oracle) in the strip between the inset's bottom edge and its parent's x axis, which
// is a few tens of pixels. The default band (tick labels 54 px, title 30 px) is taller than that strip, so the
// title landed on the parent's tick labels. The inset gets compact bands instead: smaller fonts, short ticks, tight
// gaps, so tick labels AND title fit in the strip. The title is never blanked: a decoded, shown title is true text.
import type uPlot from "uplot";

import type { PlotPayload } from "./plotdata";
import { buildOpts, type BuildOptsArgs } from "./uplotOpts";

/** Tick-label and title font sizes (px) of an inset's x axis. */
export const INSET_TICK_PX = 9;
export const INSET_TITLE_PX = 10;
/** The x axis band (tick marks and labels) and the title band, in px: 24 in all. */
export const INSET_TICK_BAND = 14;
export const INSET_TITLE_BAND = 11;

/** The inset's y axis band (tick labels and title, in px) is a fraction of the default: the tick labels were
 *  measured at the default font, so they scale with it. */
export const INSET_Y_TICK_RATIO = INSET_TICK_PX / 12;
export const INSET_Y_TITLE_BAND = 11;

/** `opts` with its x and y axes (index 0 and 1) compacted when `inset`, else `opts` itself. The y title is kept: it
 *  used to sit in the default 30 px band on top of the parent's data, and now takes 11 px beside smaller ticks. */
export function compactInsetAxes(inset: boolean, opts: uPlot.Options): uPlot.Options {
  const x = opts.axes?.[0];
  if (!inset || !opts.axes || !x) return opts;
  const family = String(x.font ?? "").replace(/^[\d.]+px\s*/, "") || "monospace";
  const labelFamily = String(x.labelFont ?? "").replace(/^\S+\s+[\d.]+px\s*/, "") || "system-ui, sans-serif";
  opts.axes[0] = {
    ...x,
    size: INSET_TICK_BAND,
    gap: 1,
    font: `${INSET_TICK_PX}px ${family}`,
    ticks: { ...x.ticks, size: 3 },
    labelSize: INSET_TITLE_BAND,
    labelGap: 0,
    labelFont: `600 ${INSET_TITLE_PX}px ${labelFamily}`,
  };
  const y = opts.axes[1];
  if (y) {
    const yFamily = String(y.font ?? "").replace(/^[\d.]+px\s*/, "") || "monospace";
    const yLabelFamily = String(y.labelFont ?? "").replace(/^\S+\s+[\d.]+px\s*/, "") || "system-ui, sans-serif";
    opts.axes[1] = {
      ...y,
      size: typeof y.size === "number" ? Math.max(14, Math.round(y.size * INSET_Y_TICK_RATIO)) : y.size,
      gap: 1,
      font: `${INSET_TICK_PX}px ${yFamily}`,
      ticks: { ...y.ticks, size: 3 },
      labelSize: INSET_Y_TITLE_BAND,
      labelGap: 0,
      labelFont: `600 ${INSET_TITLE_PX}px ${yLabelFamily}`,
    };
  }
  return opts;
}

/** `buildOpts` for one spatial panel: an inset gets the compact x axis. */
export function buildPanelOpts(payload: PlotPayload, args: BuildOptsArgs, inset: boolean): uPlot.Options {
  return compactInsetAxes(inset, buildOpts(payload, args));
}
