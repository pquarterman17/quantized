// Statistics stage — the state hook's public types, extracted from
// `useStatStage.ts` (P2.6 box 4) so the hook itself drops back under the
// 500-line module ceiling instead of carrying a grandfathered pin: the hook
// is behaviour, this file is contract. `useStatStage` re-exports every name
// here, so its importers are unchanged.

import type { StatAxisFields } from "../../lib/statAxisView";
import type { GroupNotice } from "../../lib/groupAxis";
import type { RowRange } from "../../lib/rowRange";
import type { StatMarksByMode, StatMarksMode, StatPicks } from "../../lib/plotviewSanitize";
import type { CdfY, RugPick } from "../../lib/statCdf";
import type { Dist2Extra } from "../../lib/statDist2Extra";
import type { ResolvedStatMarks, StatMarks } from "../../lib/statMarks";
import type { StatStageExporter } from "../../lib/statStageBridge";
import type { StatMode } from "../../lib/statstage";
import type { Dataset } from "../../lib/types";
import type { StatStageSeed } from "../../store/useApp";
import type { StatDrawData } from "./statRender";
import type { LevelAxes } from "./statStageLevels";
import type { FacetDraw } from "./useStatStageCompute";
import type { Dist2Picks } from "./useStatStagePicks";

export interface StatColumn {
  index: number;
  label: string;
}

export interface UseStatStageParams {
  /** The dataset under analysis (the focused wrapper passes the ACTIVE
   *  dataset; a background window passes its own bound dataset). */
  active: Dataset | null;
  yKeys: number[] | null;
  xKey: number | null;
  seriesOrder: number[] | null;
  /** The plot's own error columns (`PlotView.errKeys`, value -> error channel): a bar's whisker, over the dataset's roles. */
  errKeys?: Readonly<Record<number, number>>;
  /** The plot's row window: only these worksheet rows are read (`useStatRows`); absent = every row. */
  rowRange?: RowRange | null;
  /** Graph Builder "send to stage" cross-panel seed — a FOCUSED-stage
   *  concern: the wrapper passes the live `statStageSeed`; background
   *  windows pass null (seeding always targets the focused stage). */
  seed: StatStageSeed | null;
  /** Called once a non-null `seed` has been applied (the focused wrapper
   *  passes `clearStatStageSeed`; background windows pass a no-op). */
  onSeedConsumed: () => void;
  /** P2.6 box 2 — the window's persisted `PlotView.statHideEmptyLevels` /
   *  `statShowGroupN` (defaults false / true: see `lib/plotview`). */
  hideEmptyLevels?: boolean;
  showGroupN?: boolean;
  /** The plot's own names for its series (`PlotView.seriesLabels`, channel -> caption: an Origin legend's text, or a rename): a bar
   *  chart names its series by them, as the line plot's legend does. */
  seriesLabels?: Record<number, string>;
  /** P2.6 box 1 — the window's persisted `PlotView.statMarks` (review
   *  finding 6: per-mode, `lib/plotviewSanitize.StatMarksByMode` — the hook
   *  reads out its OWN current mode's bucket, `marksByMode?.[mode]`, never
   *  the whole object, so one mode's choice can never read as another's
   *  default), and the writer that merges a patch into the CURRENT mode's
   *  bucket only (one undo entry). Both absent = the hook keeps the marks
   *  itself (not persisted). */
  marks?: StatMarksByMode | null;
  onMarksChange?: (mode: StatMarksMode, patch: StatMarks, label?: string) => void;
  /** The window's persisted `PlotView.statPicks` (plot type, columns, Q-Q /
   *  histogram / bar options) and its writer — see `useStatStagePicks`.
   *  Both absent = the hook keeps the picks itself (not persisted). */
  picks?: StatPicks | null;
  /** The plot's Y-axis breaks (`AxisFormat.breaks`): elided on the value axis of a half / split violin, paired
   *  and vertical lollipop plot (`lib/statBreaks`). Absent = none. */
  yBreaks?: readonly (readonly [number, number])[] | null;
  onPicksChange?: (update: (p: StatPicks) => StatPicks, label?: string) => void;
  /** The window's axis fields (`lib/statAxisView`): range, step, format, grid, titles, sizes. Absent = none set. */
  axes?: StatAxisFields | null;
}

export interface StatStageState {
  hasData: boolean;
  mode: StatMode;
  setMode: (m: StatMode) => void;
  /** All channels (0..) — the Q-Q/Histogram value picker. */
  columns: StatColumn[];
  /** The channels the plot draws, one box / violin per channel when no "group by" is picked (the right axis' columns). */
  plotted: readonly number[];
  /** Channels that read as categorical — the Box/Violin "group by" picker. */
  categoricalCols: StatColumn[];
  /** Channels whose values the marginal colour / size pickers read as levels (a level table or a typed override). */
  levelCols?: readonly number[];
  /** null = "(per plotted channel)" fallback (no categorical column picked). */
  groupCol: number | null;
  setGroupCol: (i: number | null) => void;
  /** Group R — the NESTED second factor for Box/Violin/Strip: one box per
   *  (groupCol, group2Col) cell that has finite values, in nested order.
   *  null = no nesting (the ordinary one-box-per-level plot). Inert unless
   *  `groupCol` is set and names a DIFFERENT column; see
   *  `lib/statstage.maskStaleCategoricalPicks`. */
  group2Col: number | null;
  setGroup2Col: (i: number | null) => void;
  valueCol: number;
  setValueCol: (i: number) => void;
  dist: string;
  setDist: (d: string) => void;
  bins: string;
  setBins: (b: string) => void;
  fit: string | null;
  setFit: (f: string | null) => void;
  /** Extra columns the histogram bins with `valueCol` (one graph, shared edges). */
  histCols: number[];
  setHistCols: (c: number[]) => void;
  /** CDF plot (item 20): Y as proportion / count, the DKW band, and the rug
   *  option shared with the histogram (fit and extra columns reuse `fit` /
   *  `histCols`). */
  cdfY: CdfY;
  setCdfY: (y: CdfY) => void;
  cdfBand: boolean;
  setCdfBand: (b: boolean) => void;
  rug: RugPick | undefined;
  setRug: (patch: RugPick) => void;
  /** Marginal plot / ridgeline options (item 20; see `useStatStagePicks`). */
  dist2: Dist2Picks;
  setDist2: (patch: Partial<Dist2Picks>) => void;
  setDist2Extra: (patch: Partial<Dist2Extra>) => void;
  /** Bar mode only (gap #20): grouped (false, clustered side-by-side) vs
   *  stacked (true, one bar per category). */
  barStack: boolean;
  setBarStack: (s: boolean) => void;
  /** A stacked bar normalised to 100 % per category (Origin's 100 % stack). */
  barPercent: boolean;
  setBarLayout: (l: "grouped" | "stacked" | "percent") => void;
  /** P2.6 box 1: the resolved marks this stage draws with (and exports),
   *  and the patch writer (persisted + undoable when the caller wired
   *  `onMarksChange`). Review finding 9: the four legacy boolean shorthands
   *  that used to sit here (`showPoints`/`showMeanCI`/`showConnectMeans` +
   *  their setters) are gone — every caller reads/writes `marks` directly
   *  (`StatMarksControls.tsx`'s own convention already did). */
  marks: ResolvedStatMarks;
  /** Bar mode: the bound error column(s) whose values can be the whiskers
   *  (`BarChartData.errorColumn`) -- the picker then offers "from column".
   *  null = none. */
  errorColumn: string | null;
  setMarks: (patch: StatMarks, label?: string) => void;
  /** Gap audit 8 lane SIG: why comparisons draw nothing (null: fine / off) and
   *  the compared groups' labels (the Dunnett control picker's options). */
  comparisons: { error: string | null; labels: string[] };
  /** Box/Violin/Strip/Bar "facet by" column (GUI_INTERACTION #11) — null = no
   *  facet (the ordinary single-panel draw). A persisted pick
   *  (`PlotView.statPicks`); background windows drop it (see the module
   *  doc). */
  facetCol: number | null;
  /** Bar mode: the channel behind each drawn series, in order (a legend row's caption is typed on it). */
  barValueChannels?: readonly number[];
  setFacetCol: (i: number | null) => void;
  /** P1.4 Color-by: the grouping factor whose level colours each glyph (null:
   *  by position); only the group column or the nest take effect. */
  colorCol: number | null;
  setColorCol: (i: number | null) => void;
  busy: boolean;
  error: string | null;
  /** Non-fatal note (e.g. an offline degrade) shown alongside the plot. */
  note: string | null;
  /** P2.6 box 2: empty levels, small / unbalanced groups and dropped rows
   *  (`lib/groupAxis.groupNotice`), or null when there is nothing to say. */
  groupNotice: GroupNotice | null;
  /** P2.6 box 1: "Error bars: SD" / "SE of the mean" / "95% CI of the
   *  mean" while any error bar is drawn (`statErrorNote.figureErrorNote`),
   *  else null — shown under the plot and exported verbatim as `error_note`. */
  errorNote: string | null;
  draw: StatDrawData | null;
  /** Small multiples for Box/Violin/Strip/Bar (#11) — one draw per facet-column
   *  level, non-null only when `facetCol` is set AND the mode is box/violin/
   *  bar. `draw` above is null while this is non-null (a facet grid has no
   *  single flat panel) — `exportFigure` below reads THIS instead when set
   *  (GUI_INTERACTION #12 slice 4b: faceted export renders a small-multiples
   *  figure matching this same grid, server-side via `calc.figure_facets`). */
  drawFacets: FacetDraw[] | null;
  /** Builds the same-shape request the interactive stage saw, for the
   *  "Export figure" button (a no-op when there's nothing to export yet).
   *  Renders a faceted small-multiples figure when `drawFacets` is set
   *  (GUI_INTERACTION #12 slice 4b), otherwise the flat single-panel figure
   *  from `draw`. Runs as a cancellable StatusBar op (P3.4); resolves
   *  false when the user cancelled it (nothing was saved). While a recompute
   *  is pending it first waits for the fresh draw (useStatStageExport.ts). */
  exportFigure: StatStageExporter;
  /** P2.6 box 4: the whole-plot category axis with the rows behind every
   *  slot (`statStageLevels.levelAxes`) — what the summary table and the
   *  plot's selection link read. Null outside the categorical modes. */
  axes: LevelAxes | null;
}
