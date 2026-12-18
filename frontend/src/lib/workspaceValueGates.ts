// Value-level gates for `workspaceForwardCompat.ts`: features carried by a VALUE
// of a field an older release already reads (a new `kind`, an option inside
// `view3d.ext`, a non-default axis base, an overlay sub-option). The per-field
// classification there cannot see them, so the walker asks here. Split out of
// workspaceForwardCompat.ts to keep it under the 500-line `.ts` ceiling.

import { isMeasureKind } from "./shapeMeasureFields";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

// Which kind reads which `Map3dView.ext` keys (`Stage/map3dExt.ts`, `map3dScatter.ts`). Surface and waterfall read none.
const EXT_OWNER: readonly (readonly [string, RegExp])[] = [["bars3d", /^bar/], ["vectors3d", /^vec/], ["scatter3d", /^(sc|wall)/]];

/** Overlay options added by item 24 (centroid, hull, the mean ellipse): `PlotView.overlays` / `overrides.overlays`. */
export const groupShapesOn = (o: Obj): boolean => !!o.centroid || !!o.hull || (isObj(o.ellipse) && o.ellipse.kind === "mean");

/** A view whose axis is a Category axis (`AxisFormat.category`, P6) AND holds something placed by the axis' values: typed limits or a
 *  step, typed ticks, notes, shapes or reference lines. They are saved as level POSITIONS (0, 1, 2 ...), which v0.46.0 and earlier
 *  would draw against the raw values (a numeric column picked as Category, or a text column whose level order is not its codes'):
 *  a wrong picture. So such a file is v11 (`NEW_SINCE_V046RC3`). A Category axis with none of them reads as plain numbers there. */
export const CATEGORY_ORDINALS = "AxisFormat.category=ordinals";
/** A curve read on the SECOND X axis (`SeriesStyle.topX` with `AxisFormat.top.own`, lib/topXCurves.ts). v0.46.0 keeps the style key and ignores it, and
 *  its sanitizer drops `own`, so it would draw the curve against the BOTTOM axis, at positions the top axis labels contradict: a wrong picture.
 *  So such a file is v11 (`NEW_SINCE_V046RC3`). A top axis with `own` and no flagged curve draws the same there. */
export const TOP_X_CURVES = "SeriesStyle.topX";
export const topXCurvesOn = (v: Obj): boolean =>
  isObj(v.xFmt) && isObj(v.xFmt.top) && v.xFmt.top.own === true && isObj(v.seriesStyles) && Object.values(v.seriesStyles).some((s) => isObj(s) && s.topX === true);

/** A top X axis whose typed From / To is kept as `AxisFormat.top.rangeFrom` / `to` (lib/axisTopRange.ts). v0.46.0's sanitizer builds `top` from known keys only, so it would
 *  drop both and draw the axis with factor 1 and no shift: its labels would read the bottom axis' own values, a wrong picture. So such a file is v11 (`NEW_SINCE_V046RC3`). */
export const TOP_RANGE_AUTO = "AxisFormat.top.rangeFrom";
export const topRangeAutoOn = (v: Obj): boolean => isObj(v.xFmt) && isObj(v.xFmt.top) && v.xFmt.top.kind === "linear" && typeof v.xFmt.top.rangeFrom === "number" && typeof v.xFmt.top.rangeTo === "number";

export const categoryOrdinalsOn = (v: Obj): boolean => {
  const on = (f: unknown, lim: unknown, step: unknown): boolean => isObj(f) && f.category === true && (lim != null || step != null || isObj(f.custom));
  const placed = [v.annotations, v.shapes, v.refLines].some((l) => Array.isArray(l) && l.length > 0);
  const extra = Array.isArray(v.yAxes) && v.yAxes.some((y) => isObj(y) && on(y.fmt, y.lim, y.step)); // a Category Y3+ axis with a typed range
  return extra || on(v.xFmt, v.xLim, v.xStep) || on(v.yFmt, v.yLim, v.yStep) || on(v.y2Fmt, v.y2Lim, v.y2Step) || (placed && [v.xFmt, v.yFmt, v.y2Fmt].some((f) => isObj(f) && f.category === true));
};

/** A saved result that records the row range its tool read (OG20, `lib/inputRowRange.ts`):
 *  `analysisResults[].parameters.rowRange`. MEASURED by reading v0.45.0's `analysisResult.ts`: its `parameters`
 *  sanitizer keeps any nested JSON, so the key is not dropped, but v0.45.0 would show the result with no sign of
 *  the window and save it under the unranged duplicate key. The owner chose a gated key, so it is v9. The nested
 *  `rangeId` (the named range it read, lib/namedRangeResultFreshness.ts) needs no rung of its own: it only exists under
 *  this key, and under `INPUT_ROW_RANGE_KEY` (a gated metadata key), so no file a release below v9 reads can hold one. */
export const RESULT_ROW_RANGE = "AnalysisResult.parameters.rowRange";

/** A saved Time series result that records the X window its tool read (`lib/savedXRange.ts`):
 *  `analysisResults[].parameters.xRange`. MEASURED by reading v0.46.0-rc2's `analysisResult.ts`: its `parameters`
 *  sanitizer keeps any nested JSON, so rc2 keeps the key and ignores it, and "Edit / rerun" there reopens the tool on
 *  EVERY point (owner decision 6 forbids a replay that widens). A file holding one is written as v10
 *  (`WORKSPACE_VERSION_POST_046`), which rc2 and earlier refuse. */
export const RESULT_X_RANGE = "AnalysisResult.parameters.xRange";

/** A saved Statistical Tests control chart that uses a baseline (`parameters.params.spc.baseline.mode` of "rows" or "frozen": Phase I
 *  rows whose limits are computed, or a FROZEN limit set applied to later points). A release that predates the key reopens the result
 *  with the key dropped on its next save and re-runs the chart with limits recomputed from ALL the rows, a different answer with no
 *  warning (a frozen baseline is lost). So such a file is v11 (`NEW_SINCE_V046RC3`). Mode "off" (the default, always saved) is display-only. */
export const RESULT_SPC_BASELINE = "AnalysisResult.parameters.params.spc.baseline";
const spcBaselineOn = (result: Obj): boolean => {
  const params = isObj(result.parameters) ? result.parameters.params : null;
  const base = isObj(params) && isObj(params.spc) ? params.spc.baseline : null;
  return isObj(base) && (base.mode === "rows" || base.mode === "frozen");
};

export function checkResultRange(result: unknown, found: Set<string>): void {
  if (isObj(result) && spcBaselineOn(result)) found.add(RESULT_SPC_BASELINE);
  if (isObj(result) && isObj(result.parameters) && isObj(result.parameters.rowRange)) found.add(RESULT_ROW_RANGE);
  if (isObj(result) && isObj(result.parameters) && isObj(result.parameters.xRange)) found.add(RESULT_X_RANGE);
}

/** A recorded subset range that carries PICKED ROWS: `<anything>.fitRange.rowIds` (a saved result's settings, a peak table's
 *  provenance, a fit spec, a pipeline step). MEASURED by reading v0.46.0-rc2's `analysisRangeRule` / `analysisRangeReplay`: its
 *  record is `{ x?, rows? }` and `recordedRange` reads only those, so a picks-only `{ rowIds }` opened there reads as "no range"
 *  and the replay WIDENS to the whole data (owner decision 6 forbids it); a record with an X span replays the span, not the
 *  picks. A file holding one is written as v10 (`WORKSPACE_VERSION_POST_046`), which rc2 and earlier refuse. It also fires for
 *  a signal transform's own `fitRange.rowIds`, which rc2 already read: over-gating, never under. */
export const FIT_RANGE_ROW_IDS = "fitRange.rowIds";

export const fitRangePicksOn = (o: Obj): boolean => Array.isArray(o.rowIds) && o.rowIds.length > 0;

/** A saved fit template that carries a ROW range (`analysisTemplates[].steps[].params.fitTemplate.rowRange`, version 2).
 *  MEASURED by reading v0.45.0's `sanitizeFitTemplate`: it accepts only `version: 1` and builds its result key by key,
 *  so it refuses a version-2 template (the Pipeline step then falls back to a plain {model} fit of the WHOLE data). A
 *  file holding one is written as v9, which no release below reads. */
export const FIT_TEMPLATE_ROW_RANGE = "FitTemplate.rowRange";

export function checkTemplates(list: unknown, found: Set<string>): void {
  for (const t of Array.isArray(list) ? list : []) {
    for (const step of isObj(t) && Array.isArray(t.steps) ? t.steps : []) {
      if (isObj(step) && isObj(step.params) && isObj(step.params.fitTemplate) && isObj(step.params.fitTemplate.rowRange)) found.add(FIT_TEMPLATE_ROW_RANGE);
    }
  }
}

/** A saved ROI of kind "polygon" (the map's Polygon tool): `savedRois[].kind`. MEASURED by reading v0.34.0's and
 *  v0.45.0's `store/roisCodec.ts`: `deserializeRois` accepts only rect / ruler / sector and skips any other kind with a
 *  warning, so the next save would drop the polygon. Gated at v9 (NEW_SINCE_V045). */
export const SAVED_ROI_POLYGON = "RoiDef.kind=polygon";

/** A saved BOX drawn on a plain map (`savedRois[].rect.space === "map"`, with its two channel names). MEASURED by reading
 *  v0.46.0-rc2's `store/roisCodec.ts`: its `isRoiRectShape` accepts only the RSM spaces, so `deserializeRois` skips the entry
 *  with a warning and the next save drops the box. Gated at v10 (NEW_SINCE_V046). */
export const SAVED_ROI_PLAIN_BOX = "RoiDef.rect.space=map";

/** A Stat Stage view in the Pareto mode (`statPicks.mode === "pareto"`). MEASURED by reading v0.46.0-rc2's
 *  `lib/plotviewSanitize.ts`: `sanitizeStatPicks` drops a mode it does not know, so the view would reopen as the default
 *  plot. A count Pareto carries only `paretoSum: false`, which the presence check does not see, so the mode VALUE is the
 *  gate. Gated at v10 (NEW_SINCE_V046). */
export const STAT_MODE_PARETO = "StatPicks.mode=pareto";

/** A box / violin plot with columns on a right-hand Y axis (`StatPicks.dist2Extra.rightCols` / `rightRange` / `rightStep` / `rightTitle`,
 *  lib/statRightAxis.ts, F-967). MEASURED against rc3's `cleanDist2Extra` (listed keys only): an older release drops all four and
 *  reopens every column on the LEFT axis, so the right-hand columns draw on a scale that is not theirs, a wrong picture (owner decision
 *  2026-12-12: gated, not safe-drop). `dist2Extra` alone is already v10 and rc3 / the final release read v10, so a file holding any of the
 *  four is written as v11 (`NEW_SINCE_V046RC3`), which they refuse. A file with none keeps its version, byte for byte. */
export const STAT_RIGHT_AXIS = "StatPicks.dist2Extra.rightCols";
const RIGHT_KEYS = ["rightCols", "rightRange", "rightStep", "rightTitle"] as const;

/** A polar plot whose angle column is in RADIANS (`PlotView.polar.unit`, lib/polarOptions.ts). MEASURED by reading v0.46.0's
 *  `sanitizePlotView` (`git show v0.46.0:frontend/src/lib/plotview.ts`, no `polar` key) and its `PolarStageCore` (`polarToXY(angle[k], ...)`
 *  reads the column as degrees): it would open the file with every angle 57 times too small, a wrong picture. So such a file is v11
 *  (`NEW_SINCE_V046RC3`). The label unit alone (`polar.labelUnit`) is a safe drop: v0.46.0 writes the same angles in degrees. */
export const POLAR_RADIANS = "PolarOptions.unit=rad";

export function checkSavedRois(list: unknown, found: Set<string>): void {
  for (const r of Array.isArray(list) ? list : []) {
    if (!isObj(r)) continue;
    if (r.kind === "polygon") found.add(SAVED_ROI_POLYGON);
    if (r.kind === "rect" && isObj(r.rect) && r.rect.space === "map") found.add(SAVED_ROI_PLAIN_BOX);
  }
}

/** A complex column (lib/complexColumn.ts): a column with `columnProps[c].type = "complex"`, and its imaginary parts in the sidecar
 *  `__quantized_imaginary`. MEASURED against `git show v0.46.0:frontend/src/lib/columnProps.ts` and `workspaceDatasetParse.ts`:
 *  v0.46.0 drops the `type` on open and keeps the metadata, so it would show the real part alone, as a plain column, and its
 *  exports and a re-save would carry on without the imaginary part and without a word. The label `Re(Z)` says what the numbers are,
 *  but the loss of half the data is not for a release to do quietly: a file holding one is written as v11, which v0.46.0 refuses. */
export const COMPLEX_COLUMN = "ColumnProps.type=complex";

/** Does serialized dataset `d` hold a complex column (a column type or an imaginary sidecar, in its data or its raw)? */
export function complexColumnOn(d: unknown): boolean {
  if (!isObj(d)) return false;
  if (isObj(d.columnProps) && Object.values(d.columnProps).some((p) => isObj(p) && p.type === "complex")) return true;
  return [d.data, d.raw].some((part) => isObj(part) && isObj(part.metadata) && isObj(part.metadata.__quantized_imaginary) && Object.keys(part.metadata.__quantized_imaginary).length > 0);
}

/** Add to `found` the value-level gated features of `o`, an object of `type`. */
export function checkValueGates(o: Obj, type: string, found: Set<string>): void {
  if ((type === "MapViewState" || type === "RecipeMapView") && isObj(o.view3d)) {
    // The bar / vector options and kinds: v0.45.0 reads `view3d` but drops `ext` and, for an unknown kind, the whole view.
    // Only options the CURRENT kind reads need the rung: other kinds' leftovers ride along inertly (see EXT_OWNER).
    const { ext, kind } = o.view3d;
    if (isObj(ext) && Object.keys(ext).some((k) => EXT_OWNER.find(([, re]) => re.test(k))?.[0] === kind || !EXT_OWNER.some(([, re]) => re.test(k)))) found.add("Map3dView.ext");
    if (o.view3d.kind === "bars3d" || o.view3d.kind === "vectors3d") found.add("Map3dView.kind=bars_vectors");
  }
  // A curve's own rows (v11): the styles of a plot view are a map by channel, so the nested key is found from the view.
  if (type === "PlotView" && isObj(o.seriesStyles) && Object.values(o.seriesStyles).some((st) => isObj(st) && isObj(st.rows))) found.add("SeriesStyle.rows");
  if (type === "PlotView" && isObj(o.polar) && o.polar.unit === "rad") found.add(POLAR_RADIANS);
  if (type === "Dataset" && filterNeedsNewFile(o.filter)) found.add(FILTER_CONDITIONS);
  if (type === "AxisFormat" && o.base !== undefined && o.base !== "e") found.add("AxisFormat.base=2");
  if (type === "StatPicks" && o.mode === "pareto") found.add(STAT_MODE_PARETO);
  if (type === "StatPicks" && isObj(o.dist2Extra) && RIGHT_KEYS.some((k) => o.dist2Extra && k in (o.dist2Extra as Obj))) found.add(STAT_RIGHT_AXIS);
  // A slope / distance / angle / scale-bar shape: 0.34 drops the whole shape.
  if ((type === "Shape" || type === "OverrideShape") && typeof o.kind === "string" && isMeasureKind(o.kind)) found.add(`${type}.kind=measure`);
}

/** A dataset's saved filter that holds a condition (not equal, strict bound, empty, a text test), a switched-off entry or two groups
 *  (`datasets[].filter`, lib/filterEngine.ts). MEASURED by reading v0.46.0's `sanitizeFilter` (`git show v0.46.0:frontend/src/lib/datafilterSanitize.ts`):
 *  it builds each entry from `range` / `set` by listed keys and skips any other kind, so it would DROP a condition (keeping rows the file
 *  drops: plots, fits and statistics read other rows) and would apply an entry that is off (`off` is not a listed key). Two groups would
 *  read as one (`g` is dropped: AND instead of OR). Gated at v11 (NEW_SINCE_V046RC3). A filter the old window could have written is
 *  written in its old form and keeps its version. */
export const FILTER_CONDITIONS = "Dataset.filter=conditions";

/** Does this saved filter need the version-11 file? True when it holds a condition, a switched-off entry or two groups: v0.46.0 reads
 *  `range` and `set` by listed keys, so it would drop a condition (keeping rows the file drops) and apply an entry that is off. */
export function filterNeedsNewFile(list: unknown): boolean {
  if (!Array.isArray(list)) return false;
  const groups = new Set<number>();
  for (const f of list) {
    if (!f || typeof f !== "object") continue;
    const o = f as Record<string, unknown>;
    if (o.kind === "cond" || o.off === true) return true;
    groups.add(typeof o.g === "number" ? o.g : 0);
  }
  return groups.size > 1;
}

/** A Figure Page panel that carries a SNAPSHOT BLOCK (`pages[].panels[].block`: a map picture or a values table,
 *  docs/mixed_content_page.md). MEASURED against `git show v0.46.0:frontend/src/lib/pageDocument.ts`: its
 *  `sanitizePagePanel` builds the panel from `figureId` / `label` / `title` only, so the block is dropped on open and the
 *  panel becomes an EMPTY slot that the next save writes back: the page loses the map or the table with no word. So such a
 *  file is v12 (`NEW_SINCE_V049`), which v0.49.0 and earlier refuse. `pages[].panels[].span` is a SAFE-DROP: v0.46.0 draws the panel
 *  in one cell (a plainer layout, nothing missing), so a page with spans and no block keeps its version. */
export const PAGE_BLOCK = "PageDocument.panels.block";

export const pageBlocksOn = (pages: unknown): boolean =>
  Array.isArray(pages) && pages.some((p: Obj) => Array.isArray(p?.panels) && p.panels.some((q: Obj) => isObj(q?.block)));

/** A Figure Page placed FREELY (`pages[].layout.placement`, written only as the literal "free"; absent on a grid page; each panel's
 *  `rect` means something only beside it). A release that predates the key sanitizes the layout to rows / columns / gaps, drops the
 *  placement and every panel rect, and draws and exports the panels in a GRID: a different page, no word said. So such a file is v12
 *  (`NEW_SINCE_V049`). A grid page (no placement) keeps its version. Written ahead of the lane that adds the key
 *  (`feat/figure-page-session`); tested on a hand-built page object. */
export const PAGE_FREE_PLACEMENT = "PageDocument.layout.placement";

export const pageFreePlacementOn = (pages: unknown): boolean =>
  Array.isArray(pages) && pages.some((p: Obj) => isObj(p?.layout) && (p.layout as Obj).placement === "free");

/** A Figure Page with SHARED AXES (`pages[].layout.sharedAxes`, written only as `true`): a linked grid shows tick numbers and titles on its
 *  outer panels only. A release that predates the key drops it and draws every panel with its own numbers and titles: a different figure, no
 *  word said. So such a file is v13 (`NEW_SINCE_V050`). */
export const PAGE_SHARED_AXES = "PageDocument.layout.sharedAxes";

export const pageSharedAxesOn = (pages: unknown): boolean =>
  Array.isArray(pages) && pages.some((p: Obj) => isObj(p?.layout) && (p.layout as Obj).sharedAxes === true);

/** A Figure Page with ONE PAGE LEGEND (`pages[].layout.pageLegend`, written only as `true`). A release that predates the key drops it and
 *  draws each panel's own legend instead. So such a file is v13 (`NEW_SINCE_V050`). */
export const PAGE_LEGEND = "PageDocument.layout.pageLegend";

export const pageLegendOn = (pages: unknown): boolean =>
  Array.isArray(pages) && pages.some((p: Obj) => isObj(p?.layout) && (p.layout as Obj).pageLegend === true);

/** A composite panel window with ONE PANEL PER CHANNEL (`plotWindows[].panel.cellChannels`, a list parallel to `datasetIds` holding a channel number for each
 *  cell split off a sheet, lib/panelChannelCells.ts). A release that predates the key drops it and draws every repeated cell of the sheet with ALL its channels
 *  on one axis: a different picture, no word said. So such a file is v13 (`NEW_SINCE_V050`). A window with no bound cell never writes the key. */
export const PANEL_CHANNEL_CELLS = "PlotWindow.panel.cellChannels";

export const panelChannelCellsOn = (w: unknown): boolean =>
  isObj(w) && isObj(w.panel) && Array.isArray(w.panel.cellChannels) && w.panel.cellChannels.some((c) => typeof c === "number");

/** Add every Figure Page gate that `pages` trips to `found` (one call from the reader, which sits at its size ceiling). */
export function addPageGates(pages: unknown, found: Set<string>): void {
  if (pageBlocksOn(pages)) found.add(PAGE_BLOCK);
  if (pageFreePlacementOn(pages)) found.add(PAGE_FREE_PLACEMENT);
  if (pagePinnedOn(pages)) found.add(PAGE_PINNED);
  if (pageLinkGroupOn(pages)) found.add(PAGE_LINK_GROUP);
  if (pageSharedAxesOn(pages)) found.add(PAGE_SHARED_AXES);
  if (pageLegendOn(pages)) found.add(PAGE_LEGEND);
}

/** A BAR stack that keeps its negatives apart from its positives (`SeriesStyle.stackSigned`, lib/uplotStack.ts `stackSignedOf`). A release that predates the
 *  key keeps it and ignores it: it stacks every value on ONE running total, so a stack of MIXED signs overlaps and cancels where this build draws it apart:
 *  a different picture, no word said. All-positive data reads the same there, so the flag alone gates nothing: the file is v13 (`NEW_SINCE_V050`; v0.50.0 reads
 *  v12) only when a flagged series' data column holds a negative value (`stackSignedNegative`, read from the saved datasets: a column index is the series'
 *  channel). The flag on an area or a 100 % stack changes nothing and is not gated. */
export const STACK_SIGNED = "SeriesStyle.stackSigned";
/** The channels of `v`'s series styles that are signed bar stacks. */
export const stackSignedChannels = (v: Obj): number[] =>
  isObj(v.seriesStyles)
    ? Object.entries(v.seriesStyles).flatMap(([k, s]) => (isObj(s) && s.stack === true && s.stackSigned === true && !!s.bars && s.stackPercent !== true && Number.isInteger(Number(k)) ? [Number(k)] : []))
    : [];
/** True when some saved dataset holds a negative number in one of `channels` (its `data.values` rows). */
export const stackSignedNegative = (datasets: unknown[], channels: ReadonlySet<number>): boolean =>
  datasets.some((d) => {
    const rows = isObj(d) && isObj(d.data) && Array.isArray(d.data.values) ? d.data.values : [];
    return rows.some((r: unknown) => Array.isArray(r) && [...channels].some((c) => typeof r[c] === "number" && r[c] < 0));
  });

/** A Figure Page panel PINNED to its own rectangle on a grid page (`pages[].panels[].pinned`, written only as `true`; the page's
 *  `layout.placement` stays absent, so PAGE_FREE_PLACEMENT does not see it). A release that predates the key drops it and draws the
 *  panel in its grid cell: a different page, no word said. So such a file is v13 (`NEW_SINCE_V050`; v0.50.0 reads v12). A page whose
 *  panels carry a stale `rect` and no `pinned` stays grid, and below v13. */
export const PAGE_PINNED = "PageDocument.panels.pinned";

export const pagePinnedOn = (pages: unknown): boolean =>
  Array.isArray(pages) && pages.some((p: Obj) => Array.isArray(p?.panels) && p.panels.some((q: Obj) => q?.pinned === true));

/** A Figure Page panel in a LINK GROUP (`pages[].panels[].linkX` / `linkY`: a group letter). A release that predates the keys drops
 *  them and draws every panel with its own axis range: a different figure, no word said. So such a file is v13 (`NEW_SINCE_V050`). */
export const PAGE_LINK_GROUP = "PageDocument.panels.linkGroup";

export const pageLinkGroupOn = (pages: unknown): boolean =>
  Array.isArray(pages) && pages.some((p: Obj) => Array.isArray(p?.panels) && p.panels.some((q: Obj) => typeof q?.linkX === "string" || typeof q?.linkY === "string"));
