// The text size of a legend drawn on one panel of an imported page. The legend used to be drawn at the plot's full 15 px whatever
// the panel, so on a small panel it covered most of the plot while the export scaled it with the page. One rule now, the one the
// panel's own axis text follows: the legend scales with the panel's tick text (`fitTickPx`, fitted to the panel's width) and with the
// page's band scale, and is kept to a share of the panel's height so its rows never cover the panel.

import { fitTickPx, SCREEN_TICK_PX } from "../../lib/plotTemplates";

/** The legend's size on a plot that is not scaled (`.qzk-legend .it`, shell.css). */
export const LEGEND_PX = 15;
const MIN_LEGEND_PX = 7;
/** The legend may take up to this share of the panel's height. */
const HEIGHT_SHARE = 0.5;
/** A row's height as a multiple of its font size, and the legend box's padding and title, in the same unit. */
const ROW_EM = 1.45;
const PAD_EM = 0.9;

/** px size of the legend text on a panel `width` x `height` px with `rows` rows (a title counts as one), at the page's band scale. */
export function spatialLegendPx(opts: { fontSize: number | undefined; width: number; height: number; rows: number; bandScale?: number }): number {
  const base = opts.fontSize ?? SCREEN_TICK_PX;
  const tick = fitTickPx(base, opts.width);
  const byText = (LEGEND_PX * tick) / base * (opts.bandScale ?? 1);
  const byHeight = (HEIGHT_SHARE * opts.height) / (Math.max(1, opts.rows) * ROW_EM + PAD_EM);
  return Math.max(MIN_LEGEND_PX, Math.min(LEGEND_PX, Math.floor(Math.min(byText, byHeight))));
}
