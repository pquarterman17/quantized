// The texts a page of panels draws over its frames once they are placed: the Y titles shared by a group of panels and the panels' own titles.
import type uPlot from "uplot";

import type { SpatialPanel } from "../../lib/multipanel";
import { pageInkColor } from "../../lib/pageInk";
import type { BandPlan, panelBandInfo } from "../../lib/panelBandScale";
import type { PixelRect } from "../../lib/panelLayout";
import type { SharedTitle } from "../../lib/panelSharedTitle";
import type { PlotBg } from "../../lib/plotview";
import { resolvePlotBg } from "../../lib/uplotOpts";
import { plotOutsets, statOutsets, textOutsets } from "./spatialFrameFit";
import { drawPanelTitles } from "./spatialPanelTitles";
import { drawSharedTitles } from "./spatialSharedTitles";

export interface PageTexts {
  panels: readonly SpatialPanel[];
  frames: readonly PixelRect[];
  plots: readonly (uPlot | undefined)[];
  divs: readonly HTMLElement[];
  shared: readonly SharedTitle[];
  info: readonly (ReturnType<typeof panelBandInfo> | undefined)[];
  plan: BandPlan | null;
  bg?: PlotBg;
  /** The page's own colour. */
  background?: string;
  width: number;
  fontSize?: number;
}

export function drawPageTexts(layer: HTMLElement, p: PageTexts): void {
  const { panels, frames, plots, plan, background } = p, ink = resolvePlotBg(p.bg);
  drawSharedTitles(layer, p.shared, frames, plots.map((u) => (u ? plotOutsets(u).l : 0)), p.info.map((b) => b?.yTitlePx ?? 14), pageInkColor(background) ?? ink.inkDimColor);
  const out = plots.map((u, i) => (u ? textOutsets(u, panels[i]) : statOutsets(plan, i)));
  drawPanelTitles(layer, panels, frames, out, p.width, p.fontSize, plan?.scale ?? 1, pageInkColor(background, true) ?? ink.inkColor, p.divs);
}
