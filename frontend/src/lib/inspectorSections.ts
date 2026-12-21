// The Inspector's sections as the icon strip lists them. The strip must reach
// every card the open Inspector shows (a test walks the real Inspector and
// checks this list covers it), so the card order and the plot-only set live
// here, shared by Inspector.tsx and the strip.

/** Cards that edit the plot, not the data: hidden off the Plot / Map tabs. */
export const PLOT_CARDS = new Set(["Plot objects", "Axes", "Titles & labels", "Reference lines", "Region shades", "Annotations", "Shapes", "Series style", "Fit overlays"]);

/** The Plot tab's own order: the plot's series list and the plot cards first;
 *  every other card follows under a "Data" heading. */
export const PLOT_TAB_ORDER = ["Channels", "Plot objects", "Axes", "Titles & labels", "Series style", "Fit overlays", "Reference lines", "Region shades", "Annotations", "Shapes"];

/** The strip entry that stands for every card under the "Data" heading. */
export const DATA_SECTION = "Data";
/** The strip entry for the Selection section at the top of the Plot tab. */
export const SELECTION_SECTION = "Selection";

export interface InspectorSection {
  /** The Inspector card id, or DATA_SECTION / SELECTION_SECTION. */
  id: string;
  /** Plain label for the tooltip and the accessible name. */
  label: string;
  /** One-character mark; the look is CSS's business. */
  glyph: string;
}

const MARKS: Record<string, [string, string]> = {
  [SELECTION_SECTION]: ["Selection", "◎"],
  Channels: ["Channels", "≡"],
  "Plot objects": ["Plot objects", "◇"],
  Axes: ["Axes", "⊾"],
  "Titles & labels": ["Titles and labels", "T"],
  "Series style": ["Series style", "∿"],
  "Fit overlays": ["Fit overlays", "⌒"],
  "Reference lines": ["Reference lines", "┆"],
  "Region shades": ["Region shades", "▥"],
  Annotations: ["Annotations", "✎"],
  Shapes: ["Shapes", "▭"],
  [DATA_SECTION]: ["Data", "▤"],
};

const entry = (id: string): InspectorSection => ({ id, label: MARKS[id][0], glyph: MARKS[id][1] });

/** What the strip shows for a context ("plot", "map", "empty", or another Stage
 *  tab). `popup`: curves and axes are edited in a popup, so there is no Series
 *  style card. Off the Plot tab the cards are data cards, so one Data entry
 *  stands for all of them. */
export function inspectorSections(ctx: string, stageTab: string, popup: boolean): InspectorSection[] {
  if (ctx === "empty") return [];
  if (ctx !== "plot") return [entry("Channels"), ...(ctx === "map" ? PLOT_TAB_ORDER.filter((id) => PLOT_CARDS.has(id) && id !== "Series style" && id !== "Fit overlays").map(entry) : []), entry(DATA_SECTION)];
  const ids = PLOT_TAB_ORDER.filter((id) => !(id === "Series style" && (popup || stageTab === "map")) && !(id === "Fit overlays" && stageTab === "map"));
  return [entry(SELECTION_SECTION), ...ids.map(entry), entry(DATA_SECTION)];
}
