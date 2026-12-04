// On-screen plot templates — the live analog of the server-side export style
// presets (#16). A template sets the plot's base font size and line width so the
// interactive plot roughly matches what a publication/presentation export will
// look like. Per-series width overrides still win over the template's base width.

export interface PlotTemplate {
  value: string;
  label: string;
  fontSize: number; // axis tick/label font px
  lineWidth: number; // default series stroke px (when no per-series override)
}

// The Screen template's tick-label size (px) on a plot 900 px wide and over: 1.7 % of a 950 px plot, closer to a
// journal figure than the 12 px (1.3 %) it was. The axis titles are 3 px larger (uplotOpts), and the statistics, map
// and polar stages read the same size through `textSizes` (lib/niceTicks.ts). A smaller plot scales it down (`fitTickPx`), never
// under 12 px, today's size. The Preferences "Font size" (lib/plotStylePrefsSlot) replaces it, on every plot kind.
export const SCREEN_TICK_PX = 16;

export const PLOT_TEMPLATES: PlotTemplate[] = [
  // Item 2 (owner 2026-07-09, "up the default x/y axis legend and label size"): 11 -> 12px; item 52 (2026-12-03):
  // 12 -> 16px, fitted to the plot's width. `buildOpts`'s own `args.fontSize ?? 12` fallback is a bare opts (a test).
  { value: "screen", label: "Screen (default)", fontSize: SCREEN_TICK_PX, lineWidth: 1.5 },
  { value: "aps", label: "APS (compact)", fontSize: 9, lineWidth: 1.0 },
  { value: "nature", label: "Nature", fontSize: 9, lineWidth: 1.2 },
  { value: "thesis", label: "Thesis", fontSize: 11, lineWidth: 1.5 },
  { value: "report", label: "Report", fontSize: 11, lineWidth: 1.75 },
  { value: "presentation", label: "Presentation", fontSize: 14, lineWidth: 2.5 },
  { value: "poster", label: "Poster", fontSize: 18, lineWidth: 3.5 },
];

/** The tick-label px of the Screen text on a plot `w` px wide: `base` from 900 px up, in proportion below, never
 *  under 12 px (or `base`, when the user chose less). The one rule every plot kind shares. */
export const fitTickPx = (base: number, w: number): number => Math.min(base, Math.max(12, Math.round((base * w) / 900)));

export function resolveTemplate(value: string): PlotTemplate {
  return PLOT_TEMPLATES.find((t) => t.value === value) ?? PLOT_TEMPLATES[0];
}

/** The Preferences "Default line width" when none is passed (store/prefs.ts). */
export const DEFAULT_LINE_WIDTH_PX = 1.5;

/** The stroke width (CSS px) a canvas draws a series with no explicit width:
 *  the Preferences default under the Screen template, else the template's own.
 *  The export sends the same number as points (lib/exportLineWidth.ts). */
export function canvasLineWidth(plotTemplate: string, defaultLineWidth?: number): number {
  return plotTemplate === "screen"
    ? (defaultLineWidth ?? DEFAULT_LINE_WIDTH_PX)
    : resolveTemplate(plotTemplate).lineWidth;
}

/** The Graph Builder preview's stroke width (CSS px): fixed, whatever the
 *  template or Preferences. Its encoded export draws the preview's series, so
 *  it sends this width (lib/plotEncodingExport.ts). */
export const GRAPH_PREVIEW_LINE_PX = 1.5;
