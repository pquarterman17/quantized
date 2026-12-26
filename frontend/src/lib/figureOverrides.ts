// Figure property overrides (#11) — the ONE config object behind the property
// panels. Mirrors calc/figure._apply_overrides key-for-key: every panel field
// lands as a render_figure override, no side channels. `compact` strips
// untouched values so requests stay lean and old backends keep working. Pure.

import type { LegendPos } from "./plotview";
import { compactOverrides } from "./figureOverridesSanitize";

/** An annotation's `size` is screen px (the canvas unit); every export override
 *  is points, so the view->override mappers convert here (CSS px = 0.75 pt,
 *  like the anchor-dot offsets). One unit on the wire: a stored override,
 *  publication delta or template never needs a unit flag. */
export const annotationSizePt = (px: number): number => px * 0.75;

export interface FigureOverrides {
  /** Fill under each curve in the figure background, the first curve in front (`calc/figure_waterfall_fill.py`; lib/waterfallFill.ts). */
  waterfall_fill?: boolean;
  /** The plot title is the imported Origin page's own: the export may lower the plot to show all of it (lib/importedTitle.ts). */
  title_imported?: boolean;
  font_size?: number;
  font_name?: string;
  /** Per-element sizes (pt) — `calc.figure_fonts`: absent title/legend sizes
   *  scale with `font_size`; absent label/tick sizes equal it. */
  title_size?: number;
  label_size?: number;
  tick_size?: number;
  legend_size?: number;
  legend?: { show?: boolean; loc?: string; frame?: boolean; anchor?: [number, number]; point?: [number, number]; pin?: [number, number]; columns?: number; width?: number; size?: [number, number]; title?: string };
  ticks?: { dir?: "in" | "out"; len?: number; minor?: boolean | "log" }; // "log" = log axes only (the app's own, not the checkbox)
  spines?: { top?: boolean; right?: boolean };
  x_lim?: [number | null, number | null];
  /** x drawn high-to-low (`PlotView.xReversed`): matplotlib invert_xaxis. */
  x_reversed?: boolean;
  /** X and Y exchanged (`PlotView.exchangeXY`): the figure turns on its side (calc/figure_orient.py). */
  exchange_xy?: boolean;
  /** A frame of its own round the plot area, centred on its edge, over the axes' lines (`PlotView.plotFrame`; `calc/figure_page_polish.draw_panel_frame`). */
  frame?: { color?: string; width_pt: number };
  y_lim?: [number | null, number | null];
  /** Fixed secondary (right) Y-axis range — the twinx counterpart of
   *  `y_lim`, applied by `calc.figure_y2.render_with_secondary_axis`
   *  (not `calc.figure_overrides._apply_overrides`, which only ever
   *  targets a single axes). Only meaningful when the request also sets
   *  `y2_keys` — `lib/exportFigureCommand.ts`'s `runExportFigureCommand`
   *  (via `gateY2Overrides`) strips a stale value here once it learns no
   *  channel is actually plotted on the secondary axis, so a request never
   *  carries a leftover range with no y2 axis to apply it to
   *  (GUI_INTERACTION #12 slice 4a). */
  y2_lim?: [number | null, number | null];
  /** Explicit SUBPLOT fractions (the Figure Builder's hand placement of the
   *  axes box). Page setup margins ride `page_pad` instead. */
  margins?: { left?: number; right?: number; top?: number; bottom?: number };
  /** Page setup margins as OUTER padding (each side a fraction of its page
   *  dimension): the backend lays the figure out inside the padded page
   *  (`calc.figure_layout`), so labels are never clipped. Render-time only,
   *  derived from the window's `pageSetup` (`lib/pageGeometry.marginFractions`). */
  page_pad?: { left?: number; right?: number; top?: number; bottom?: number };
  grid?: boolean;
  /** Which of `annotations` (by index) are Curve Fit labels still where the screen put them: the export sets them again for its own
   *  size (`calc/figure_fit_label.py`). Wire only, never persisted: a dragged label or a user's text is not listed. */
  fit_labels?: number[];
  /** `size` (MAIN #18 — export parity for the pointer tool's font-size
   *  resize): a per-annotation override, falling back to `font_size` (or
   *  the style preset's own font size) on the backend when absent. `anchor`
   *  (MAIN #21): `"page"` renders `x`/`y` as FIGURE-fraction placement
   *  (`xycoords="figure fraction"`, y FLIPPED — canvas y grows downward,
   *  matplotlib figure fraction grows upward) instead of axes-data
   *  coordinates; absent = the pre-#21 data-coordinate behaviour. See
   *  `calc.figure_overrides._apply_overrides`. */
  annotations?: {
    x: number;
    y: number;
    text: string;
    size?: number;
    anchor?: "page";
    /** MAIN #27 "text box": a bbox behind the text —
     *  `calc.figure_overrides._apply_overrides`'s `ann.get("frame")` branch. */
    frame?: NonNullable<import("./types").Annotation["frame"]>;
    /** `false` hides the anchor dot (absent = dot, the legacy look). */
    dot?: false;
    /** An imported Origin note: `x`/`y` are the text's top-left corner, no dot, lines kept
     *  (`calc.figure_note_text`); absent = the dot-and-label look. `"tc"` / `"bc"`: the point is the top /
     *  bottom CENTRE of the box (Origin's anchor 4 / 6, F-365). */
    corner?: true | "tc" | "bc" | "cc" | "tr" | "bl" | "br";
    /** The note's own look, the nested shape of `Annotation.look` (the Figure Builder's annotation editor writes it; `calc.figure_note_look`
     *  reads it beside the flat keys a plot's own notes send). Read key by key (`lib/objectLookRead`) where it is used. */
    look?: import("./types").Annotation["look"];
  }[];
  /** Manual axis breaks (gap #21, export-side): elided `[lo, hi]` x-ranges,
   *  rendered as twinned panels with diagonal break glyphs
   *  (`calc.figure._render_impl`). `lib/facet.suggestBreaks` proposes
   *  candidates from a gap scan of the x column. */
  x_breaks?: [number, number][];
  /** MAIN #27 drawn shapes (arrow/line/rect/ellipse) —
   *  `calc.figure_shapes._apply_shapes`. Mirrors `Shape` minus the `id`
   *  (the wire shape needs no identity, unlike the screen's editable list). */
  shapes?: {
    kind: "arrow" | "line" | "rect" | "ellipse" | "slope" | "distance" | "angle" | "scalebar" | "polyline" | "polygon" | "curve" | "freehand";
    /** A many-point shape's points (`Shape.pts`), 2 to 1000 pairs. */
    pts?: [number, number][];
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    x3?: number;
    y3?: number;
    length?: number;
    orient?: "h" | "v";
    text?: string;
    triangle?: boolean;
    arc?: boolean;
    anchor?: "page";
    stroke?: string;
    fill?: string;
    opacity?: number;
    width?: number;
    dash?: boolean;
  }[];
  /** Export-fidelity gap (2026-08-11): fixed X/Y reference lines (Hc/Tc
   *  markers, a zero line, a critical edge…) — `lib/uplotOverlays.ts`'s
   *  refLinePlugin. Mirrors `RefLine` minus `id` (the wire needs no
   *  identity, unlike the screen's editable list — same reasoning as
   *  `shapes` above). Always the PRIMARY axes — `RefLine` has no
   *  secondary-axis concept, unlike `RegionShade` below. See
   *  `calc.figure_decor._apply_ref_lines`. */
  ref_lines?: {
    axis: "x" | "y" | "y2";
    value: number;
    /** A line on the frame (`RefLine.edge`): drawn on that end of the axes, not at `value`; `show_value` labels it with that limit. */
    edge?: "from" | "to";
    show_value?: boolean;
    label?: string;
    /** UI-only identity retained when a saved export is reopened as an
     * editable FigureDocument. The backend renderer safely ignores both. */
    group_id?: string;
    group_label?: string;
    stick?: {
      intensity: number;
      baseline: number;
      height: number;
      color: string;
      visible: boolean;
      show_label: boolean;
    };
  }[];
  /** Export-fidelity gap (2026-08-11): filled rectangular region bands
   *  (Origin `Rect*` film-stack shading, decode-plan #41) —
   *  `lib/uplotOverlays.ts`'s regionShadePlugin. Mirrors `RegionShade`
   *  minus `id`. `axis: 1` renders on the SECONDARY (y2) scale when the
   *  request has one (`y2_keys` set and non-empty); falls back to the
   *  primary scale otherwise — matches the screen's own `hasY2` fallback.
   *  See `calc.figure_decor._apply_region_shades`/`_split_region_shades_by_axis`. */
  region_shades?: { x1: number; x2: number; y1: number; y2: number; fill: string; axis?: 0 | 1; full_height?: boolean }[];
  /** The magnifier inset (`PlotView.inset`, sent while `insetMode` is on):
   *  an inset axes at `at` (main-frame fractions, top-origin) showing the
   *  source region `x` × `y` with the plot's own series and scales, plus the
   *  source outline and, with `lines`, its connectors —
   *  `calc.figure_inset.apply_inset`. No `x`: the export seeds the screen's
   *  central third; no `y`: autoscaled over that x window. On a dual-Y
   *  figure the y2 series draw on a twin inset axis ranged by `y2` (as last
   *  drawn; absent = autoscaled), as the screen's inset does. */
  inset?: { x?: [number, number]; y?: [number, number]; y2?: [number, number]; at: [number, number, number, number]; lines?: boolean };
  /** Graph layers (`PlotView.layers`, origin gap audit 3 #15): inset graphs
   *  of other data, images and tables at main-frame fractions, with every
   *  inset axis already resolved (range, ticks, tick text) so the export
   *  draws what the screen drew — `lib/graphLayersWire.ts`,
   *  `calc.figure_layers.apply_layers`. */
  layers?: import("./graphLayersWire").LayerWire[];
  /** Line of fit / smoother / density ellipse (`PlotView.overlays`, gap audit 8):
   *  `lib/plotOverlays.ts` `overlaysWire`, drawn by `calc.figure_overlays_draw`. */
  overlays?: Record<string, unknown>;
  /** Point labels (`PlotView.pointLabels`, gap audit 8): the laid-out list
   *  (`lib/figurePointLabels.ts`), drawn by `calc.figure_point_labels`; `s` is the
   *  index among the shown curves, `note` the line printed under the plot. */
  point_labels?: {
    points: { x: number; y: number; text: string; s: number; av?: true }[]; note?: string;
    /** Wave 53: a curve's own look by series index (`position`, `offset`, `size`, `font`, `color`, `angle`; `calc.figure_point_labels.read_look`). */
    looks?: Record<number, { position?: string; offset?: number; size?: number; font?: string; color?: string; angle?: number }>;
    /** Plan item 18: place the labels so they avoid each other (`calc.label_placement`); absent = off. */
    avoid?: { leader_distance: number; leader_width: number; leader_dashed: boolean };
  };
}

// `compactOverrides` (lib/figureOverridesSanitize.ts) and `sanitizeFigureOverrides`
// (lib/figureOverridesParse.ts, workspace-load only) (with the helpers only
// they use) were split out (bundle diet slice 12): the entry needs only the first,
// the merge / legend /
// y2-gate helpers below serve the lazy Figure Builder and exporters.
// Re-exported so existing importers are unchanged.
export { compactOverrides } from "./figureOverridesSanitize";
export { sanitizeFigureOverrides } from "./figureOverridesParse";

/** Overlay publication settings without replacing a partially specified nested group. */
export function mergeFigureOverrides(
  canonical: FigureOverrides | undefined,
  publication: FigureOverrides | null | undefined,
): FigureOverrides | undefined {
  if (!publication) return canonical;
  const merged: FigureOverrides = { ...canonical, ...publication };
  if (canonical?.legend || publication.legend) merged.legend = { ...canonical?.legend, ...publication.legend };
  if (canonical?.ticks || publication.ticks) merged.ticks = { ...canonical?.ticks, ...publication.ticks };
  if (canonical?.spines || publication.spines) merged.spines = { ...canonical?.spines, ...publication.spines };
  if (canonical?.margins || publication.margins) merged.margins = { ...canonical?.margins, ...publication.margins };
  return compactOverrides(merged) ?? undefined;
}

export const LEGEND_LOCS = [
  "best",
  "upper right",
  "upper left",
  "lower left",
  "lower right",
  "center left",
  "center right",
  "upper center",
  "lower center",
  "outside right",
  "outside top",
  "auto",
] as const;

/** The screen's corner-preset legend position (`ne`/`nw`/`se`/`sw`) as a
 *  matplotlib `loc` string — MAIN #18's export-parity mapping for the
 *  non-free-position case (a free `legendXY` uses `loc: "axes"` +
 *  `anchor` instead, matching `calc.figure_overrides`' existing #14
 *  drag-to-place handling verbatim). */
export function legendPosToLoc(pos: LegendPos): string {
  const loc: Record<LegendPos, string> = {
    // calc.figure_overrides: "best" for up to eight series, then "outside
    // right" — the screen's auto rule (lib/legendAutoPlace).
    auto: "auto",
    ne: "upper right",
    nw: "upper left",
    se: "lower right",
    sw: "lower left",
  };
  return loc[pos];
}

/** Second-pass gate for the two override fields `liveViewOverrides` cannot
 *  compute correctly on its own, because it only sees raw store state
 *  before the caller has derived which channels are ACTUALLY plotted on
 *  the secondary axis (GUI_INTERACTION #12 slice 4a):
 *    - `y2_lim` must not reach the request when nothing is plotted on y2
 *      (a stale range from a since-untagged y2 channel would otherwise
 *      leak through — the request would have no y2 axis to apply it to).
 *    - `ticks.minor` must ALSO turn on for a log-scaled secondary axis,
 *      not just a log primary xScale/yScale — folded into the SAME single
 *      boolean `_apply_overrides` already reads (see its caller,
 *      `runExportFigureCommand`, for the exact OR condition).
 *  `liveViewOverrides` itself stays a pure function of raw state (and its
 *  own unit tests keep exercising it directly with no knowledge of the
 *  plotted split) — this runs ONLY at the `runExportFigureCommand` call
 *  site, once `y2Plotted`/`minorTicks` are known. */
export function gateY2Overrides(
  ov: FigureOverrides | undefined,
  opts: { y2Plotted: boolean; minorTicks: boolean },
): FigureOverrides | undefined {
  if (!ov && !opts.minorTicks) return ov;
  const { y2_lim, ticks, ...rest } = ov ?? {};
  return (
    compactOverrides({
      ...rest,
      ...(opts.y2Plotted ? { y2_lim } : {}),
      ticks: opts.minorTicks ? { ...ticks, minor: ticks?.minor === true || "log" } : ticks,
    }) ?? undefined
  );
}
