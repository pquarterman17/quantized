// The Stat Stage's statistical-plot and bar-chart export requests
// (`routes/export_statplots`), split out of `figures.ts` (its 500-line module
// ceiling). `figures.ts` re-exports everything here, so no importer changed.

import type { ConnectWire, CurveWire } from "../boxConnect";
import type { BoxLookWire } from "../boxLook";
import type { BoxRule } from "../boxRule";
import type { StripLookWire, ViolinLookWire } from "../statModeLookWire";
import type { ComparisonMarks } from "../statComparisons";
import type { StatInsetWire } from "../statInset";
import { postDownload } from "./http";

/** One box/violin small-multiple panel (GUI_INTERACTION #12 slice 4b —
 *  StatStage's faceted export). `kind` is per-facet MODE FIDELITY: a violin
 *  facet that degraded to box ON SCREEN (its own /api/statplots/violin call
 *  failed independently of its sibling facets) carries `kind: "box"` so the
 *  export shows the SAME degrade rather than a fresh recompute; omitted
 *  falls back to the request's own top-level `kind`. */
import type { TextFontWire } from "./figures";
export interface StatplotFacetSpec {
  label: string;
  kind?: StatplotFigureSpec["kind"];
  data: number[][];
  labels?: string[] | null;
  /** Review finding 2: this panel's own canvas y-domain (box only — see
   *  `StatplotFigureSpec.y_domain`'s doc), each panel autoscaling
   *  independently as it already does on screen. */
  y_domain?: [number, number] | null;
  /** Review finding 4: this panel's OWN [outer, inner] pairs, one per
   *  `labels` entry — a nested axis's pairs are per-panel data (each
   *  panel's own composite labels), so they never ride the request's
   *  SHARED top-level `axis_style.tiers` (which has no single panel's
   *  labels to describe). Null/absent outside a nested plot. */
  tiers?: [string, string][] | null;
  /** JMP_GAP J5 residual: this panel's groups' ORIGINAL rows, parallel to
   *  `data` — its jittered points hash the screen's `(row, category)`.
   *  Absent: the panel draws no jittered points. */
  point_row_indices?: number[][] | null;
  /** Where this panel's connect-means line lifts (a hidden empty level sat
   *  before that group), as the flat request's `connect_breaks`. */
  connect_breaks?: boolean[] | null;
  /** P1.4 Color-by: each group's colour level (null: by position), with the
   *  request's `palette` (lib/statColor). */
  color_levels?: (number | null)[] | null;
  /** Item 20: this panel's own variant options (half / split violin layout, paired, lollipop, a stacked
   *  histogram), as `StatplotFigureSpec.dist3` carries them for one flat plot. */
  dist3?: StatplotFigureSpec["dist3"];
  /** Item 20: this panel's own marginal options (`kind: "marginal"`, `data` = `[xs, ys]` of its rows), as
   *  `StatplotFigureSpec.marginal` carries them for one flat plot. */
  marginal?: StatplotFigureSpec["marginal"];
}

/** A statistical-plot export request (StatStage's "Export figure" button):
 *  `data` is a list of groups for box/violin, or one flat sample for
 *  qq/histogram — the SAME raw values the interactive stats/box, /violin,
 *  /qq, /histogram calls saw, so the exported figure matches the stage.
 *  `facets` (optional) renders a faceted box/violin small-multiples grid
 *  instead of the flat single panel — `data`/`labels` above are still
 *  required by the wire shape but unused server-side in that case. */
export interface StatplotFigureSpec {
  /** The magnifier inset of a flat box / violin / histogram plot (`calc/statplots_inset.py`). */
  inset?: StatInsetWire;
  /** A facet grid only: the legend's and the plot title's font (`PlotView.legendFont` / `titleFont`, size in points), applied to every panel's title and legend and the figure title. */
  text_fonts?: Partial<Record<"legend" | "title", TextFontWire>>;
  kind: "box" | "violin" | "qq" | "probability" | "histogram" | "strip" | "cdf" | "marginal" | "ridgeline" | "sideviolin" | "paired" | "lollipop" | "pareto";
  data: number[][] | number[];
  labels?: string[] | null;
  fmt?: string;
  style?: string;
  dist?: string;
  bins?: string | number;
  fit?: string | null;
  title?: string;
  x_label?: string;
  y_label?: string;
  dpi?: number;
  filename?: string;
  facets?: StatplotFacetSpec[] | null;
  // JMP_GAP J5: box/strip mark completion. `show_points` scatters each
  // group's raw finite values jittered with the SAME deterministic
  // (rowIndex, category) hash (lib/jitter.ts) the interactive canvas uses;
  // `point_row_indices` (parallel to `data`) supplies each group's ORIGINAL
  // dataset row indices so the export matches the screen. `show_mean_ci`
  // overlays a mean +/- 95% CI diamond+whisker marker.
  show_points?: boolean;
  point_row_indices?: number[][] | null;
  show_mean_ci?: boolean;
  // JMP_GAP J5 residual: connect-group-means "interaction plot" line
  // (box/strip only) through each group's mean, in on-screen category order.
  show_connect_means?: boolean;
  // P2.6 box 2 (calc.figure_group_notes): an EMPTY group in `data` keeps its
  // slot with an n=0 marker; `show_n` adds each group's n on a top axis;
  // `caveat` (lib/groupAxis.balanceCaveat) becomes a figure footnote.
  show_n?: boolean;
  caveat?: string | null;
  // P2.6 box 1: which error bar the figure draws ("Error bars: SE of the
  // mean", lib/statMarks.errorBarNote) -- a footnote line above the caveat.
  error_note?: string | null;
  // Significance brackets / compact letters, laid out (lib/statComparisons
  // `ComparisonMarks`; calc.figure_stat_comparisons draws them).
  comparisons?: ComparisonMarks | null;
  /** An Origin box page's colour legend (entry k names colour k) and significance stars (`calc.figure_stat_page_marks`), flat panel only. */
  /** The x of every box (1-based slot units) on an Origin page with proven box positions (`lib/statGroupPositions`); absent = x = 1..N. */
  x_positions?: number[] | null;
  /** Plan item 53: the boxes' looks (one wire object per plotted box, null = none) and the axis span (`lib/boxLook`, `Stage/statExportDomain`). */
  box_layout?: {
    looks: (BoxLookWire | null)[]; span?: number; curves?: (CurveWire | null)[]; connect?: ConnectWire;
    violins?: (ViolinLookWire | null)[]; strips?: (StripLookWire | null)[]; bandwidth?: string | number;
  } | null;
  color_legend?: string[] | null;
  /** Each legend entry's own swatch colour (`#rrggbb[aa]`, null: the palette's): the fill of the boxes at its level (`Stage/statLegendFills`). */
  color_legend_fills?: (string | null)[] | null;
  /** Where the colour legend stands (`legendPlace`): Origin's own place ("at", with `legend_at`), a corner that covers nothing, or outside the
   *  plot above the `n=` captions ("outside", in `legend_rows` rows): one rule for screen and figure. */
  legend_loc?: "upper left" | "upper right" | "lower left" | "lower right" | "at" | "outside" | null;
  legend_at?: { x: number; y: number } | null;
  legend_rows?: 1 | 2 | null;
  page_stars?: { x: number; y: number; text: string; anchor: "tc" | "bc" }[] | null;
  /** Origin's significance brackets (two arms and a bar, data units), drawn under the stars' conditions. */
  page_brackets?: { x1: number; y1: number; x2: number; y2: number; bar: number }[] | null;
  // P2.6 box 1 (calc.figure_stat_marks / calc.figure_category_axis): raw
  // points, jitter width, summary marker, error bars, label options.
  points?: "all" | "outliers" | "none" | null;
  jitter_width?: number | null;
  summary?: "none" | "mean" | "median" | null;
  error_bars?: "none" | "sd" | "se" | "ci95" | null;
  ci_level?: number | null; // percent, for "ci95"; absent: 95
  box_rule?: BoxRule | null; // a box's quartile and whisker rule (lib/boxRule), absent: the default
  axis_style?: CategoryAxisStyleWire | null;
  /** Per group: the connect-means line lifts BEFORE it (a hidden empty level
   *  sat there). Absent = only empty groups and nested boundaries break it. */
  connect_breaks?: boolean[] | null;
  /** Review finding 2 (P2.6 review): the canvas's own value-axis range
   *  (`Stage/statStageExport.canvasYDomain`) for `kind: "box"` / `"strip"`.
   *  The canvas's domain intentionally spans every raw datum (fliers, hidden
   *  points) so toggling a mark never rescales the plot; matplotlib instead
   *  autoscales to whatever it actually drew, which narrows whenever a mark
   *  is hidden (e.g. `points: "none"`). Sending the canvas's exact range as
   *  an explicit y-limit (`ax.set_ylim`) makes the two agree exactly rather
   *  than reconciling two different autoscale rules. `null`/absent = no
   *  forced limit (today's autoscale-to-drawn-artists behaviour); violin has
   *  no such divergence (its domain is the KDE curve's own extent). */
  y_domain?: [number, number] | null;
  /** P1.4 Color-by (lib/statColor): each group's colour LEVEL, aligned with
   *  `data` (null: by position), and the palette as hex, indexed by level. */
  color_levels?: (number | null)[] | null;
  palette?: string[] | null;
  /** Item 20: `kind: "cdf"` (`data` = one list per column) takes Y as a
   *  proportion or count and the DKW band; a fitted CDF rides `fit`. */
  cdf?: { y: "proportion" | "count"; band: boolean } | null;
  /** Item 20: rug ticks along X (histogram / cdf); length is axes-fraction. */
  rug?: { length: number; opacity: number } | null;
  /** Item 20: `kind: "marginal"` (`data` = `[xs, ys]`) draws a histogram / box / rug on each axis;
   *  `kind: "ridgeline"` (`data` = one list per group) takes the row overlap and KDE bandwidth. */
  marginal?: {
    kind: "histogram" | "box" | "rug" | "density" | "violin";
    /** Opt-in encodings, one value per complete row (`calc.statplots_marginal`): a group split
     *  (ids + names), a colour column, a size column. A group split and a colour column are exclusive. */
    group?: number[];
    group_labels?: string[];
    color?: number[];
    color_label?: string;
    size?: number[];
    size_label?: string;
    /** A text-coded colour / size column: `color` / `size` are level ids into these names. */
    color_levels?: string[];
    size_levels?: string[];
    /** Opt-in explicit bin width per axis (`calc.statplots_binwidth`), histogram strips only. */
    bin_x?: { width: number; start?: number };
    bin_y?: { width: number; start?: number };
    /** Opt-in quartile rule of the box strips (`calc.box_rule`); absent = linear quartiles. */
    box_rule?: { quantile: string };
    /** Opt-in: the right strip's own kind (`kind` is the top strip's); absent = both follow `kind`. */
    kind_right?: "histogram" | "box" | "rug" | "density" | "violin";
  } | null;
  /** Opt-in `colors` (palette entries replaced by index) and `legend` (`calc.statplots_ridge_style`). */
  ridgeline?: { overlap: number; bw: "scott" | "silverman" | number; each?: boolean; colors?: (string | null)[]; legend?: boolean } | null;
  /** Item 20: half / split violin (`data` = one list per group, placed by `slots` / `sides`), paired
   *  (`data` = `[before, after]`), lollipop (one list per group), or a stacked multi-column histogram. */
  dist3?:
    | { type: "sideviolin"; style: "half" | "split"; slots: number[]; sides: ("left" | "right")[]; slot_labels: string[]; levels: string[]; bw: "scott" | "silverman" | number; marks?: "median" | "quartiles" | "both"; mean?: boolean; rain?: boolean; legend?: boolean; breaks?: [number, number][] }
    | { type: "paired"; ci: boolean; direction?: boolean; direction_colors?: string[]; tol?: number; lines?: boolean; line_width?: number; legend?: boolean; breaks?: [number, number][] }
    | { type: "lollipop"; stat: "mean" | "median"; sort: "none" | "asc" | "desc"; horizontal?: boolean; whisker?: "sd" | "sem" | "ci"; caps?: boolean; legend?: boolean; breaks?: [number, number][] }
    | { type: "pareto"; count: boolean; table: boolean; bar_color?: string; line_color?: string; right_label?: string; cutoff?: number; keep_order?: boolean; centred?: boolean; right_max?: number }
    | {
      type: "stack"; stack: boolean; percent?: boolean; side?: boolean; legend?: boolean; breaks?: [number, number][];
      /** The opt-in fixed bins, bar height and cumulative line (`lib/statHistOpts.histWire`), with the colour of a lone series' line. */
      fixed?: { width?: number; count?: number; begin?: number; end?: number; closed: "left" | "right" };
      height?: "count" | "percent" | "probability" | "density"; cumulative?: boolean; cum_color?: string;
    }
    | { type: "qq"; orientation: "theory" | "data"; line: "ls" | "quartile" | "moment"; band?: "order" | "wald"; level?: number }
    | { type: "ridgeline"; overlap: number; bw: "scott" | "silverman" | number; each?: boolean; colors?: (string | null)[]; legend?: boolean }
    | null;
}

/** P2.6 box 1: the category-axis label options (routes/export_statplots.
 *  CategoryAxisStyle) — rotation, wrap width in characters, two-tier nested
 *  axis. Built by `lib/statMarks.axisStyleWire` from the screen's options. */
export interface CategoryAxisStyleWire {
  rotation: number;
  wrap: number | null;
  tiered: boolean;
  /** "auto": the figure applies the wrap-or-rotate rule in its own geometry
   *  (`calc.figure_category_axis.fit_category_labels`). */
  fit?: "auto" | null;
  /** The group table under the axis: the strings the canvas prints (`lib/axisTable`). */
  table?: { rows: { label: string; cells: string[] }[] };
  /** Group brackets under a two-tier axis instead of separators. */
  brackets?: boolean;
}

/** Render a statistical plot (box/violin/Q-Q/histogram) server-side
 *  (matplotlib) and download it (gap #16). `signal`: see exportFigure. */
export function exportStatplotFigure(body: StatplotFigureSpec, signal?: AbortSignal, save?: (blob: Blob, filename: string) => unknown): Promise<void> {
  return postDownload("/api/export/statplot-figure", body, `statplot.${body.fmt ?? "pdf"}`, signal, save);
}

// ── Categorical (bar/column) plots — gap #20 ────────────────────────────────
// Same category x series matrix the interactive stat stage's "bar" mode
// computes locally (lib/barlayout.buildBarMatrix): `values[group][series]` is
// the mean, `errors[group][series]` the SEM (null = no error bar for that
// cell), so the exported figure matches the on-screen bars exactly.

/** One bar-chart small-multiple panel (GUI_INTERACTION #12 slice 4b —
 *  StatStage bar mode's faceted export). Self-contained (own `groups`): a
 *  facet-column level can be absent from one slice, so panels never share
 *  one category set. */
export interface CategoricalFacetSpec {
  label: string;
  groups: string[];
  series: string[];
  values: (number | null)[][];
  errors: (number | null)[][];
  /** P2.6 box 2: [group][series] n -> an n=K label over each grouped bar. */
  counts?: number[][] | null;
  /** JMP_GAP J5 residual: this panel's grouped-bar points / summary marker
   *  (the flat request's `points` .. `raw_rows`, over this panel's cells). */
  points?: "all" | "outliers" | "none" | null;
  jitter_width?: number | null;
  summary?: "none" | "mean" | "median" | null;
  raw?: number[][][] | null;
  raw_rows?: number[][][] | null;
  /** P1.4 Color-by: each category's colour level, with the request's `palette`. */
  color_levels?: (number | null)[] | null;
}

/** A grouped/stacked bar-chart export request (StatStage bar mode's "Export
 *  figure" button). `facets` (optional) renders a faceted small-multiples
 *  grid instead of the flat single panel — `groups`/`series`/`values` above
 *  are still required by the wire shape but unused server-side in that case. */
export interface CategoricalFigureSpec {
  /** The magnifier inset of a flat bar plot (`calc/statplots_inset.py`). */
  inset?: StatInsetWire;
  /** A facet grid only: the legend's and the plot title's font (`PlotView.legendFont` / `titleFont`, size in points), applied to every panel's title and legend and the figure title. */
  text_fonts?: Partial<Record<"legend" | "title", TextFontWire>>;
  /** `PlotView.showLegend`: a multi-series bar draws its series legend only while it is on (absent = on). */
  show_legend?: boolean;
  /** The corner the canvas put that legend in when a note or a significance mark stands where it would be (`statBarLegendPlace`); absent = the preset's place. */
  legend_loc?: string;
  groups: string[]; // category tick labels, in axis order, in axis order
  series: string[]; // series (legend) labels, in stack/cluster order
  values: (number | null)[][]; // [group][series] bar height (mean); null = no data (P2.6 box 2)
  errors: (number | null)[][]; // [group][series] error half-width: SEM, or SD / 95% CI (P2.6 box 1); null = no whisker
  counts?: number[][] | null; // P2.6 box 2: [group][series] n labels (grouped bars)
  caveat?: string | null; // P2.6 box 2: lib/groupAxis.balanceCaveat, as a footnote
  error_note?: string | null; // P2.6 box 1: lib/statMarks.errorBarNote, footnote line above it
  comparisons?: ComparisonMarks | null; // significance brackets / letters, laid out
  axis_style?: CategoryAxisStyleWire | null; // P2.6 box 1: label rotation / wrap
  stacked?: boolean; y_domain?: [number, number] | null; // y_domain: a fixed value-axis range (an Origin layer's Y)
  fmt?: string;
  style?: string;
  title?: string;
  x_label?: string;
  y_label?: string;
  dpi?: number;
  filename?: string;
  facets?: CategoricalFacetSpec[] | null;
  // P2.6 box 1 (calc.figure_stat_marks.overlay_bar_marks), grouped bars of the
  // flat panel: raw points / jitter / summary marker; `raw[group][series]` the
  // cell's finite values, `raw_rows` their original rows (the jitter's hash).
  points?: "all" | "outliers" | "none" | null;
  jitter_width?: number | null;
  summary?: "none" | "mean" | "median" | null;
  raw?: number[][][] | null;
  raw_rows?: number[][][] | null;
  /** P1.4 Color-by (lib/statColor): each category's colour LEVEL (every
   *  series of it; null: by series), and the palette as hex. */
  color_levels?: (number | null)[] | null;
  palette?: string[] | null;
}

/** Render a grouped/stacked bar chart server-side (matplotlib) and download
 *  it (gap #20). `signal`: see exportFigure. */
export function exportCategoricalFigure(body: CategoricalFigureSpec, signal?: AbortSignal, save?: (blob: Blob, filename: string) => unknown): Promise<void> {
  return postDownload("/api/export/categorical-figure", body, `bar.${body.fmt ?? "pdf"}`, signal, save);
}
