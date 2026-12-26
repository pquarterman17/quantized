// The Format panel's ONE card order, and the sections its icon strip lists. The
// strip must reach every card the open panel shows (a test walks the real
// Inspector and checks this list covers it), so the order and the plot-only set
// live here, shared by Inspector.tsx and the strip.
//
// The order never changes with what is selected or loaded (GUI redesign 6.5): a
// card that does not apply is left out, the others keep their places. A
// selection opens its card and scrolls to it. Above the first card sits the
// Selection section (the selected object's live controls).

/** Axes, series (plot objects), titles and labels, legend, overlays. */
const PLOT_GROUP = [
  "Axes",
  "2-D map",
  "Plot objects",
  "Series style",
  "Point labels",
  "Channels",
  "Titles & labels",
  "Legend",
  "Fit overlays",
  "Reference lines",
  "Region shades",
  "Annotations",
  "Shapes",
];

/** The cards under the "Data" heading. */
export const DATA_CARDS = [
  "Notes",
  "Error columns",
  "Corrections",
  "Channel statistics",
  "How this was imported",
  "Metadata",
  "Origin provenance",
  "Macro recorder",
];

export const INSPECTOR_ORDER = [...PLOT_GROUP, ...DATA_CARDS];

/** Cards that edit the plot, not the data: hidden off the Plot / Map tabs. */
export const PLOT_CARDS = new Set(PLOT_GROUP.filter((id) => id !== "Channels" && id !== "2-D map"));

/** The cards with their own strip icon. The map card has none. */
const STRIP_ORDER = PLOT_GROUP.filter((id) => id !== "2-D map");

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
  "Point labels": ["Point labels", "⁕"],
  Legend: ["Legend", "☰"],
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
  const onMap = ctx === "map" || stageTab === "map";
  const applies = (id: string) => !(id === "Series style" && (popup || onMap)) && !((id === "Fit overlays" || id === "Point labels") && onMap);
  if (ctx !== "plot") {
    const plot = ctx === "map" ? STRIP_ORDER.filter((id) => id === "Channels" || (PLOT_CARDS.has(id) && applies(id))) : ["Channels"];
    return [...plot.map(entry), entry(DATA_SECTION)];
  }
  return [entry(SELECTION_SECTION), ...STRIP_ORDER.filter(applies).map(entry), entry(DATA_SECTION)];
}
