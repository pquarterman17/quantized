// The title of one panel (F-1614): the one the figure entries it stands for decode (`plot_title`, on the first layer of a shared frame),
// with its size in points of Origin's page and that page's tick size. A page of panels shows it over the panel, never as the plot's title.
import type { OriginFigureEntry } from "./originFigures";
import { tickOf } from "./originTextSize";
import type { SpatialPanel } from "./multipanel";

export function panelTitleFor(ids: readonly string[] | undefined, entries: readonly Pick<OriginFigureEntry, "id" | "figure">[]): SpatialPanel["title"] {
  for (const id of ids ?? []) {
    const fig = entries.find((e) => e.id === id)?.figure;
    const text = fig?.plot_title?.trim();
    if (!text) continue;
    const pt = fig?.text_pt?.plot_title;
    const tick = tickOf(fig?.text_pt);
    return { text, ...(pt ? { pt } : {}), ...(tick > 0 ? { tick } : {}) };
  }
  return undefined;
}
