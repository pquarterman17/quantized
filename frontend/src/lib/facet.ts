// Faceting + axis-break suggestion (ORIGIN_GAP_PLAN #21). Pure — no React /
// store / fetch.
//
// `facetSlices` is the shared row-slicing primitive (one level -> one
// row-sliced DataStruct): the xy family wraps it as `facetPayloads` for the
// Graph Builder preview (GraphPreview.tsx) and the MAIN stage's facet grid
// (`facetByColumn` -> `facetPanels`, `MultiPanelStage.tsx`); the categorical
// marks (box/violin/bar, GUI_INTERACTION #11) call it directly from
// `lib/plotspec.specToRender` (builder preview) and `Stage/useStatStage`
// (the live Stat Stage), re-running their own group/bar pipeline per slice
// instead of building a PlotPayload. `sharedXDomain` (lib/facetDomains.ts) is the xy facet
// grid's one bit of extra derived state: a fixed x-range computed ONCE across
// every panel so the small multiples read on the same horizontal scale (the
// point of faceting is comparing shape across levels, not just presence).
//
// A FOURTH mode (gap #21's last residual) reuses `suggestBreaks`:
// `breakPayloads` slices one series into one panel per x-segment implied by a
// set of breaks, and the store's `breakAtGaps` action (mirrors
// `facetByColumn`) populates `breakPanels` for `MultiPanelStage`'s paneled
// x-break render. Breaks are the opposite sharing axis from facets: facet
// panels are independent row-slices that share ONE x-domain (`sharedXDomain`);
// break panels are contiguous x-slices of the SAME series that share ONE
// y-domain (`sharedYDomain`) and each keep their OWN local x-range (the
// break bounds clamped to the data extent -- see `BreakPanel.xRange`).

import type { ColorScatterSpec } from "./colorscatter";
import { categoryLevels, resolveCategoryLabels } from "./barlayout";
import { sliceRowSidecars } from "./rowSidecars";
import { breakComposition, facetComposition, type Composition } from "./composition";
import { buildColumns, defaultDenseChannels, type PlotPayload } from "./plotdata";
import { analysisData } from "./rowstate";
import { TEXT_FACET_BASE, textFacetRows } from "./textFacet";
import type { DataStruct, Dataset } from "./types";

export interface FacetPanel {
  label: string;
  payload: PlotPayload;
  /** The dataset channel index behind each `payload.series` entry, in the
   *  same order. Carried rather than re-derived because the per-panel list
   *  is `yChannels ?? defaultDenseChannels(<this panel's rows>, xKey)` --
   *  the default (null `yChannels`) case can legitimately differ panel to
   *  panel, so a caller cannot reconstruct it from the binding alone. Both
   *  consumers of a channel-keyed per-series override need it (BUG-014): the
   *  facet grid's own `seriesLabels` on screen
   *  (`Stage/facetGridRender.ts`) and the facet export's panel labels
   *  (`lib/figureSpecFacets.ts`). */
  channels: number[];
  /** Plan item 24: the rows of the data the panels were cut from (`facetSlices`'s `rows`) behind the payload's rows,
   *  so a per-point text symbol can read its row's text. Absent on hand-built panels (no per-point text). */
  rows?: readonly number[];
  /** An ENCODED panel's (a grid split by a group or an encoding) dataset rows behind its points: `rowIds[j]` is the row
   *  of the dataset the panels were built over (`lib/encodedPanelRows.ts` checks it point by point). */
  rowIds?: readonly number[];
  /** `rows` index the data's OWN rows, not its analysis view: a panel that greys the excluded rows draws every row of
   *  its level (`lib/facetExcluded.greyFacetPanels`). */
  full?: true;
}

export interface FacetSlice {
  label: string;
  data: DataStruct;
  /** `rows[j]` is the row index into the `data` ARGUMENT passed to
   *  `facetSlices` that slice-local position j came from — ascending, the
   *  same order as `data.time`/`data.values`. Exists so an `IndexedGroupSpec`
   *  built from `s.data` (e.g. a faceted strip/box-points overlay) can carry
   *  ORIGINAL dataset rows: pass `rows` — composed with
   *  `rowstate.analysisRowIds` when `data` is the analysis view — as
   *  `statstage.resolveGroupsIndexed`'s `rowIds`, so its jitter and the
   *  selection link's point rings match the flat panel's (P2.6 review
   *  finding 7). */
  rows: readonly number[];
}

/** Split `data` into one row-sliced `DataStruct` per distinct level of
 *  `facetCol` (ascending) — the shared row-slicing idiom every faceted mark
 *  builds on: the xy family via `facetPayloads` below, box/violin/bar via
 *  `lib/plotspec.specToRender` and `Stage/useStatStage` (GUI_INTERACTION #11).
 *  Category labels resolve the same way bar charts do
 *  (`lib/barlayout.resolveCategoryLabels` — a metadata text-label column when
 *  present, else formatted numeric levels). Rows whose facet value is
 *  non-finite belong to no slice (dropped everywhere). `[]` when `facetCol`
 *  has no finite levels at all. */
export function facetSlices(data: DataStruct, facetCol: number): FacetSlice[] {
  // A text-column facet key (lib/textFacet.ts): each row's level is its text, the levels in order of first appearance.
  const text = facetCol >= TEXT_FACET_BASE ? textFacetRows(data, facetCol) : null;
  const by: unknown[] = text ?? (facetCol < 0 ? data.time : data.values.map((row) => row[facetCol]));
  const levels = text ? ([...new Set(text)].filter(Boolean) as unknown as number[]) : categoryLevels(data, facetCol);
  if (levels.length === 0) return [];
  const labels = text ? (levels as unknown as string[]) : resolveCategoryLabels(data, facetCol, levels);
  return levels.map((lvl, i) => {
    const rows: number[] = [];
    for (let r = 0; r < by.length; r++) if (by[r] === lvl) rows.push(r);
    const sliced: DataStruct = {
      ...data,
      // BUG-006: row-indexed metadata sidecars follow the same rows.
      metadata: sliceRowSidecars(data.metadata, rows),
      time: rows.map((r) => data.time[r]),
      values: rows.map((r) => data.values[r]),
    };
    return { label: labels[i], data: sliced, rows };
  });
}

/** Split `data` into one panel per distinct level of `facetCol`: each panel's
 *  payload is built (via `buildColumns`, same xKey/yChannels semantics as the
 *  main plot) from ONLY the rows at that level (`facetSlices`). The xy
 *  family's small-multiples panel — see `facetSlices` for the shared slicing
 *  rules (label resolution, non-finite/empty-level handling). */
export function facetPayloads(
  data: DataStruct,
  facetCol: number,
  xKey: number | null,
  yChannels: number[] | null,
  columnProps?: Dataset["columnProps"],
): FacetPanel[] {
  return facetSlices(data, facetCol).map((s) => {
    // Resolve the channel list HERE and hand the same array to
    // `buildColumns`, so `channels[i]` is the channel behind
    // `payload.series[i]` by construction rather than by a matching rule two
    // callers would have to keep in sync.
    const channels = yChannels ?? defaultDenseChannels(s.data, xKey);
    return {
      label: s.label,
      payload: buildColumns(s.data, null, xKey, channels, columnProps),
      channels,
      rows: s.rows,
    };
  });
}

/** Suggest manual axis breaks by gap detection over a (usually sorted) x
 *  column: any adjacent-point gap at least `gapFactor`× the MEDIAN adjacent
 *  gap is a candidate break — the elided `[loBeforeGap, hiAfterGap]` x-range.
 *  Pure detection only (no decision on how many breaks to keep — a caller
 *  can sort the result by gap width and take the top N). Matches the export
 *  contract `calc.figure._validate_overrides`'s `x_breaks` expects: sorted,
 *  non-overlapping `[lo, hi]` pairs with `lo < hi`, `lo`/`hi` both inside the
 *  data range. Needs >=3 finite points to have a meaningful "typical" gap;
 *  returns `[]` otherwise. */
export function suggestBreaks(xs: readonly number[], gapFactor = 4): [number, number][] {
  const finite = xs.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (finite.length < 3) return [];
  const gaps: number[] = [];
  for (let i = 1; i < finite.length; i++) gaps.push(finite[i] - finite[i - 1]);
  const sortedGaps = [...gaps].sort((a, b) => a - b);
  const median = sortedGaps[Math.floor(sortedGaps.length / 2)];
  if (!(median > 0)) return [];
  const breaks: [number, number][] = [];
  for (let i = 0; i < gaps.length; i++) {
    if (gaps[i] >= median * gapFactor) breaks.push([finite[i], finite[i + 1]]);
  }
  return breaks;
}

export interface BreakPanel {
  payload: PlotPayload;
  /** The dataset channel index behind each `payload.series` entry, in the
   *  same order -- carried for exactly the reason `FacetPanel.channels` is
   *  (BUG-014 round 5): the per-panel list is
   *  `yChannels ?? defaultDenseChannels(<this panel's x-slice>, xKey)`, and
   *  with a null `yChannels` the density heuristic runs over each segment's
   *  OWN rows, so two break panels of the same view can legitimately hold
   *  different channels (a channel finite only after the gap is dense in the
   *  last panel and absent from the first). A caller therefore cannot
   *  reconstruct it from the view's binding; `Stage/breakPanelRender.ts`
   *  projects the store's channel-keyed `seriesLabels` through THIS list. */
  channels: number[];
  /** This panel's x-domain — the per-panel `xLim` `MultiPanelStage` applies,
   *  since a break panel's whole point is showing only its own x-slice, not
   *  the full (elided-gap) span.
   *
   *  It is the panel's BREAK BOUNDS clamped to the data's own finite x extent
   *  — `[max(segment lo, data min), min(segment hi, data max)]` — which is
   *  the `bounds` list the export renderer builds
   *  (`calc/figure_break.render_breaks_impl`: `lo = data min`, then one
   *  `(lo, b0)` per break with `lo = b1` after it, and a final `(lo, data
   *  max)`; each panel then does `ax.set_xlim(lo, hi)`) WHENEVER every break
   *  lies inside the data extent and leaves at least one row in every
   *  segment — the shape the Figure Builder and `suggestBreaks` produce. For
   *  those, screen and export elide the SAME x-ranges and size their panels
   *  the same way.
   *
   *  It is NOT the same list for three shapes the export wire still accepts
   *  (`calc/figure_overrides._validate_overrides` rejects only `lo >= hi`,
   *  unsorted and overlapping pairs — never an out-of-range one), because
   *  this builder drops empty segments and clamps while `render_breaks_impl`
   *  emits `len(breaks) + 1` panels unconditionally and clamps nothing. Those
   *  three are a recorded BUG-012 residual (measured numbers on the entry in
   *  `plans/BUGS_AND_ISSUES.md`), not a regression of this fix: the behaviour
   *  is unchanged from before it. `lib/facet.test.ts` pins the empty-middle-
   *  segment one so the residual cannot silently change.
   *
   *  It used to be the segment's own min/max data x instead (BUG-012 review
   *  F2). That agrees with the bounds only when the authored break endpoints
   *  are themselves data points — true for every `suggestBreaks` output
   *  (`[finite[i], finite[i + 1]]`), and therefore for every live
   *  `breakAtGaps` gesture, but NOT for a break typed into the Figure
   *  Builder's breaks panel or carried by a plot recipe: an authored
   *  `[[2.2, 2.8]]` over x = 0..5 elided `(2, 3)` on screen while the export
   *  elided `(2.2, 2.8)`, with different panel width ratios to match. */
  xRange: [number, number];
  /** This panel's own rows of the source data, in payload row order — what its
   *  error bars are read from (`Stage/breakPanelRender.ts`), as the flat plot's
   *  are from the whole dataset. Absent on hand-built panels: no bars. */
  data?: DataStruct;
  /** The rows of the data the panels were cut from (`breakPayloads`' `data` argument) behind this panel's payload
   *  rows, ascending: what the Select rows box reads to name SHEET rows (lib/panelSheetRows.ts). Absent on
   *  hand-built panels. */
  rows?: readonly number[];
  /** G24 row states: the colour-scatter spec of each series of this panel that asks for them, keyed by uPlot column
   *  (1-based), its fills and glyphs aligned to the payload rows (`lib/breakRowStates`). Absent: none. */
  colorBy?: ReadonlyMap<number, ColorScatterSpec>;
  /** The payload and `rows` were cut from the FULL rows (excluded ones drawn grey, `lib/breakMarks.greyBreakPanels`), so
   *  `rows` index the view itself, not its analysis view (as `FacetPanel.full`). */
  full?: true;
}

/** Split `data` into one panel per contiguous x-segment implied by `breaks`
 *  (sorted-or-not, non-overlapping `[lo, hi]` gap ranges — typically
 *  `suggestBreaks`'s own output): everything at or below the first break's
 *  `lo` is panel 0, everything between one break's `hi` and the next break's
 *  `lo` is the next panel, and everything at or above the last break's `hi`
 *  is the final panel. Each panel's payload is built via `buildColumns` from
 *  ONLY the rows whose x falls in that segment — the same row-slicing idiom
 *  `facetPayloads` uses. A segment with no finite x rows at all is dropped
 *  (never renders an empty panel). `[]` when `breaks` is empty. */
export function breakPayloads(
  data: DataStruct,
  xKey: number | null,
  yChannels: number[] | null,
  breaks: readonly [number, number][],
): BreakPanel[] {
  if (breaks.length === 0) return [];
  const sorted = [...breaks].sort((a, b) => a[0] - b[0]);
  const xs = xKey == null ? data.time : data.values.map((row) => row[xKey]);
  // The data extent the outermost bounds clamp to -- `render_breaks_impl`'s
  // own `xlo`/`xhi` (the finite min/max of the WHOLE x column, not of any one
  // segment). Unused when no row has a finite x: every segment is then empty
  // and drops out below.
  // Do not spread the full column into Math.min/max: a large imported scan
  // exceeds the JS argument limit and makes an otherwise valid figure crash.
  let dataLo = Infinity;
  let dataHi = -Infinity;
  for (const value of xs) {
    if (!Number.isFinite(value)) continue;
    if (value < dataLo) dataLo = value;
    if (value > dataHi) dataHi = value;
  }
  if (dataLo === Infinity) dataLo = -Infinity;
  if (dataHi === -Infinity) dataHi = Infinity;
  const segments: [number, number][] = [];
  let prevHi = -Infinity;
  for (const [lo, hi] of sorted) {
    segments.push([prevHi, lo]);
    prevHi = hi;
  }
  segments.push([prevHi, Infinity]);

  const panels: BreakPanel[] = [];
  for (const [lo, hi] of segments) {
    const rows: number[] = [];
    for (let r = 0; r < xs.length; r++) {
      const v = xs[r];
      if (Number.isFinite(v) && v >= lo && v <= hi) rows.push(r);
    }
    if (rows.length === 0) continue;
    const sliced: DataStruct = {
      ...data,
      time: rows.map((r) => data.time[r]),
      values: rows.map((r) => data.values[r]),
    };
    // Resolve the channel list HERE and hand the same array to
    // `buildColumns`, so `channels[i]` is the channel behind
    // `payload.series[i]` by construction -- identical to `facetPayloads`.
    const channels = yChannels ?? defaultDenseChannels(sliced, xKey);
    const payload = buildColumns(sliced, null, xKey, channels);
    panels.push({ payload, channels, xRange: [Math.max(lo, dataLo), Math.min(hi, dataHi)], data: sliced, rows });
  }
  return panels;
}

/** Rebuild a live facet `Composition` from a durable binding
 *  (`FigureDocument.bindings.facetKey`) -- the ONE derivation
 *  (FIGURE_AUTHORING_WORKFLOW_PLAN F4.4) that makes a facet arrangement
 *  survive anywhere a window's view gets rehydrated (focus switch, workspace
 *  reopen) instead of `store/windows.ts`'s `focusTransientReset` silently
 *  dropping it, and the same mechanism that turns a resolved recipe's
 *  `facetKey` binding (`store/plotRecipeApply.ts`'s `applyResolvedRecipe`,
 *  which already stores it on the new figure's document) into an actual
 *  small-multiples grid once that figure is focused. Mirrors `facetByColumn`'s
 *  own build (same `facetPayloads` call over the dataset's ANALYSIS view --
 *  row exclusion/filter, guards #50/#53 -- so a restored facet honors
 *  whatever rows are currently in play, exactly like a fresh gesture would).
 *  Returns null (an ordinary plot) when there's no binding, no bound
 *  dataset, or the column has no finite levels to arrange -- never throws. */
export function facetCompositionFromBinding(
  dataset: Dataset | null | undefined,
  facetKey: number | null,
  xKey: number | null,
  yKeys: number[] | null,
): Composition | null {
  if (facetKey == null || !dataset) return null;
  return facetComposition(facetPayloads(analysisData(dataset) ?? dataset.data, facetKey, xKey, yKeys, dataset.columnProps));
}

/** Rebuild a live paneled-x-break `Composition` from the durable break
 *  ranges a figure persists (`FigureDocument.plot.axisBreaks.x`) -- the break
 *  counterpart of `facetCompositionFromBinding` above, and the ONE place a
 *  break arrangement is ever constructed (BUG-012): the store's live
 *  `breakAtGaps` gesture and `useEffectiveComposition`'s durable fallback
 *  both call THIS, so a reopened document panels exactly the way the live
 *  gesture did instead of the two builds drifting apart. Same
 *  `breakPayloads` call over the dataset's ANALYSIS view (row
 *  exclusion/filter, guards #50/#53) as `facetCompositionFromBinding` makes
 *  for facets, so a restored break honors whatever rows are currently in
 *  play.
 *
 *  Returns null (an ordinary plot) when there are no breaks, no bound
 *  dataset, or fewer than TWO panels survive -- `breakAtGaps`' own "not
 *  enough data on both sides of a break to panel" refusal, kept here so the
 *  durable fallback cannot render a one-panel "break" the live gesture would
 *  have declined. Never throws. */
export function breakCompositionFromBreaks(
  dataset: Dataset | null | undefined,
  breaks: readonly [number, number][] | null | undefined,
  xKey: number | null,
  yKeys: number[] | null,
  grey?: boolean,
): Composition | null {
  // `!breaks?.length` FIRST, before `analysisData` (review round 3, finding
  // 2): both call sites (`Stage/useEffectiveComposition.ts`,
  // `BackgroundPlotWindow.tsx`) gate this behind a `useMemo`, so it runs on
  // every RECOMPUTATION whose deps changed, not literally every render --
  // still frequent, since the dataset object's identity changes on every row
  // edit, exclusion toggle and filter change, and `active`/`xKey`/`yKeys` are
  // deps too (round-3 review NIT 2). The overwhelmingly common case among
  // those recomputations is a plain XY figure with no break at all.
  // `analysisData` is not free -- `droppedRows` -> `pruneExcluded` copies
  // `time` + `values` whenever the dataset has any excluded row, and re-runs
  // the Data Filter predicate over every row when one is active. Measured on
  // this tree (2026-09-17, in-repo vitest/jsdom, one machine -- expect this
  // to vary), 50 000 rows with one excluded row, no facet and no break, 100
  // calls: ~273-318 ms without this line (~2.7-3.2 ms per call, three runs),
  // ~0.1 ms with it. `breakCompositionFromData` re-checks the same
  // condition, so this line is a pure guard and changes no result.
  if (!breaks?.length || !dataset) return null;
  return breakCompositionFromData(analysisData(dataset) ?? dataset.data, breaks, xKey, yKeys, grey && dataset.data);
}

/** `breakCompositionFromBreaks` over a DataStruct that has already been
 *  resolved to the analysis view — the ONE place `breakComposition` is ever
 *  called (BUG-012 review NIT 13 ratchets that; `lib/facet.test.ts`'s
 *  "single construction site" test greps for it). The store's `breakAtGaps`
 *  action calls this directly because it has already computed
 *  `analysisData(ds)` for its own gap detection, and re-deriving it inside
 *  the builder scanned every row a second time (review NIT 17); every other
 *  caller goes through `breakCompositionFromBreaks` above. */
export function breakCompositionFromData(
  data: DataStruct | null | undefined,
  breaks: readonly [number, number][] | null | undefined,
  xKey: number | null,
  yKeys: number[] | null,
  all?: DataStruct | false,
): Composition | null {
  if (!breaks?.length || !data) return null;
  const panels = breakPayloads(data, xKey, yKeys, breaks);
  if (panels.length >= 2) return breakComposition(panels, { breaks, xKey, yKeys });
  // `all`: every row the plot draws (excluded ones grey). When the kept rows leave under two panels, a segment of
  // excluded rows still is one, as in the export's partition (`breakRowStates` greys them; `full` marks the rows).
  const cut = all ? breakPayloads(all, xKey, yKeys, breaks).map((p) => ({ ...p, full: true as const })) : [];
  return cut.length >= 2 ? breakComposition(cut, { breaks, xKey, yKeys }) : null;
}

/** The arrangement a SAVED figure shows on screen when the live render cache
 *  (`AppState.composition`) is gone -- the ONE durable derivation, shared by
 *  `Stage/useEffectiveComposition`'s fallback and by the P4.2 regression
 *  matrix's screen leg, so "what the canvas draws" has a single definition
 *  including its PRECEDENCE.
 *
 *  Precedence when a figure carries BOTH a facet binding and saved breaks:
 *  the facet grid wins. That mirrors the EXPORT path, where
 *  `routes/export_figures.py` branches on `if req.facets:` before the flat
 *  renderer is reached at all, and `calc/figure_facets.render_facets_figure`
 *  honors only the narrow override subset a facet grid can show (`x_breaks`
 *  is not in it) -- so screen and export resolve that combination the same
 *  way instead of each picking a side. */
export function durableComposition(
  dataset: Dataset | null | undefined,
  facetKey: number | null,
  xBreaks: readonly [number, number][] | null | undefined,
  xKey: number | null,
  yKeys: number[] | null,
  grey?: boolean,
): Composition | null {
  return (
    facetCompositionFromBinding(dataset, facetKey, xKey, yKeys) ??
    breakCompositionFromBreaks(dataset, xBreaks, xKey, yKeys, grey)
  );
}
