// Which gated field belongs to which rung of the `.dwk` version ladder (see the ladder rule in
// `workspaceForwardCompat.ts`, which classifies the fields and reads these sets). Split out of that module
// to keep it under the size ceiling. THE LADDER RULE applies here: a released rung's set is FROZEN
// (`workspaceForwardCompat.test.ts` pins it). v0.46.0-rc3 reads v10, so NEW_SINCE_V046 is FROZEN too: the next gated
// field needs a new rung: v11, `NEW_SINCE_V046RC3` below. v0.47.0-v0.49.0 read v11, so that set is FROZEN too: the next gated
// field goes in `NEW_SINCE_V049` (v12, last in this file).

import { CATEGORY_ORDINALS, TOP_X_CURVES, TOP_RANGE_AUTO, FILTER_CONDITIONS, COMPLEX_COLUMN, FIT_RANGE_ROW_IDS, FIT_TEMPLATE_ROW_RANGE, RESULT_X_RANGE, SAVED_ROI_PLAIN_BOX, STAT_MODE_PARETO, STAT_RIGHT_AXIS, POLAR_RADIANS, RESULT_SPC_BASELINE, PAGE_BLOCK, PAGE_FREE_PLACEMENT, PAGE_PINNED, PAGE_LINK_GROUP, PAGE_SHARED_AXES, PAGE_LEGEND, PANEL_CHANNEL_CELLS, STACK_SIGNED } from "./workspaceValueGates";
import { RECIPE_GATED_FEATURES, V12_RECIPE_FEATURES, V14_RECIPE_FEATURES } from "./workspaceRecipeCompat";
import { GATED_METADATA_KEYS, V11_METADATA_KEYS, metadataFeature } from "./workspaceMetadataGate";

/** Every gated metadata feature name (`Dataset.metadata.<key>`), the metadata-key gate's entries in NEW_SINCE_V045. */
export const GATED_METADATA_FEATURES: readonly string[] = GATED_METADATA_KEYS.map(metadataFeature);

/** Gated fields added AFTER v0.38.0. v0.35-v0.38 accept a version-6 file, so
 *  v6 alone does not protect these: each one's 0.38 sanitizer drops it on
 *  open + save (`git show v0.38.0:` axisFormat.sanitizeAxisExtras has no
 *  `divideMark`, plotviewSanitize.sanitizeStatPicks no `barPercent` /
 *  `valueRange`, errorRoles' binding no `origin`). A file holding one is
 *  written as v7 (`WORKSPACE_VERSION_POST_038`), which 0.34-0.38 all refuse.
 *  EXTENDING: a field gated after this release goes here too (the test pins
 *  every other gated field as one v0.38.0 already read). */
export const NEW_SINCE_V038: ReadonlySet<string> = new Set([
  "AxisFormat.divideMark", "ErrorBinding.origin", "StatPicks.barPercent", "StatPicks.valueRange",
  "StatPicks.histCols", "ExportSeriesStyle.stack", "ExportSeriesStyle.float", "Dataset.cellRules",
  "StatMarks.comparisons", "StatMarks.compareMethod", "StatMarks.compareControl", "StatMarks.compareExact",
  "PlotView.overlays", "PlotView.pointLabels",
]);

/** Gated fields added AFTER v0.38.0 that v0.45.0 STILL READS (so they are not
 *  new since v0.45.0). v0.39-v0.41 accept a version-7 file and read the
 *  top-level keys one by one, so v7 alone does not protect these. A file
 *  holding one is written as v8 (`WORKSPACE_VERSION_POST_041`), which
 *  0.34-0.41 all refuse (owner decision D10, WORKSPACE_LAYOUT_PLAN). FROZEN:
 *  v0.45.0 is released and reads v8, so a field gated since goes in
 *  NEW_SINCE_V045, never here (a test pins this set's exact contents). */
export const NEW_SINCE_V041: ReadonlySet<string> = new Set([
  "Workspace.windowLayout", "Dataset.rowStyle",
]) // rowStyle: G24, gated conservatively (not measured against v0.41.0);

/** Gated fields added AFTER v0.45.0. v0.42-v0.45 accept a version-8 file, so v8
 *  alone does not protect these (measured: v0.45.0's own parseWorkspace +
 *  serializeWorkspace dropped each one from a v8 file on open + save). A file
 *  holding one is written as v9 (`WORKSPACE_VERSION_POST_045`), which 0.34-0.45
 *  all refuse. FROZEN: v0.46.0-rc2 is released and reads v9, so a field gated
 *  since goes in NEW_SINCE_V046, never here. THE RULE: once a release that reads the top rung ships, a new gated
 *  field needs a NEW rung: freeze this set, add `WORKSPACE_VERSION_POST_0NN`,
 *  `NEW_SINCE_V0NN` and `featuresV0NNWouldDrop`, and extend the backend's
 *  `WORKSPACE_VERSIONS`. (v8 was forgotten for four releases: fields gated
 *  after v0.45.0 were filed under v8, which v0.45.0 opens and drops from.) */
export const NEW_SINCE_V045: ReadonlySet<string> = new Set([
  "Workspace.ternaryFigures", "Workspace.namedRanges", "StatPicks.cdfY", "StatPicks.cdfBand", "StatPicks.rug",
  "StatPicks.marginal", "StatPicks.ridgeOverlap", "StatPicks.ridgeBw", "StatPicks.ridgeEach", "StatPicks.marginalSize", "StatPicks.marginalColor", "StatPicks.marginalSplit",
  "StatPicks.violinSide", "StatPicks.pairedCi", "StatPicks.lollipopStat", "StatPicks.lollipopSort", "StatPicks.histStack",
  "StatPicks.violinMarks", "StatPicks.pairedDirection", "StatPicks.lollipopHoriz", "StatPicks.histSplit",
  "StatPicks.violinMean", "StatPicks.violinRain", "StatPicks.pairedTol", "StatPicks.histPercent", "StatPicks.lollipopWhisker",
  "StatPicks.lollipopCaps", "StatPicks.ridgeShared",
  "ExportSeriesStyle.rug", "ExportSeriesStyle.rug_length", "ExportSeriesStyle.rug_opacity",
  "ExportSeriesStyle.symbol_gap", "ExportSeriesStyle.line_front", "ExportSeriesStyle.double_line",
  "ExportSeriesStyle.marker_text", "ExportSeriesStyle.marker_text_size", "ExportSeriesStyle.marker_text_from", "ExportSeriesStyle.error_box", "ExportSeriesStyle.stack_total",
  "AxisFormat.equal", "AxisFormat.anchor", "MapViewState.cellLabels", "MapViewState.scaleBar", "PointLabels.avoid", "PointLabels.text", "Shape.kind=measure", "OverrideShape.kind=measure",
  // A 3-D view v0.45.0 reads but narrows: it keeps no `ext` and an unknown kind (bars3d, vectors3d) makes it
  // drop the whole 3-D view (MEASURED against v0.45.0's `sanitizeMap3d`: unknown kind -> undefined, fields listed one by one).
  "Map3dView.ext", "Map3dView.kind=bars_vectors",
  // Item 24: v0.45.0 reads `PlotView.overlays` but its sanitizer keeps only line / smoother / ellipse{level}
  // (MEASURED by reading v0.45.0's `sanitizePlotOverlays`): centroid, hull and ellipse.kind="mean" are dropped,
  // and a hull-only set becomes "no overlays" (a "mean" ellipse would silently reopen as the data ellipse).
  "PlotOverlays.groupShapes",
  // Item 23: supplied-p-value significance marks; v0.45.0's sanitizeStatMarks keeps only its listed keys.
  "StatMarks.sig",
  // ROW_RANGE_CONTRACT 9.1 (R2): v0.45.0's view sanitizer keeps known keys only, so it would draw every row.
  "PlotView.rowRange",
  "PlotView.panelRowRanges",
  // Legend and plot-title fonts: v0.45.0's view sanitizer keeps known keys only (MEASURED by reading it).
  "PlotView.legendFont", "PlotView.titleFont",
  // OG20: a saved snapshot result's recorded row range (lib/inputRowRange.ts); measured in workspaceValueGates.
  "AnalysisResult.parameters.rowRange",
  // Curve Fit: a fit template carrying a row range (version 2; lib/fitTemplates.ts), measured in workspaceValueGates.
  FIT_TEMPLATE_ROW_RANGE,
  // Nested recipe fields (item 7, workspaceRecipeCompat.ts): psdScaling (the Distribution CI settings are safe-drop, not here).
  ...RECIPE_GATED_FEATURES.filter((f) => !V12_RECIPE_FEATURES.includes(f) && !V14_RECIPE_FEATURES.includes(f)), // v12 / v14 recipe features have their own rungs
  // A saved ROI of kind "polygon": v0.34.0 and v0.45.0 skip an unknown kind on open (measured in workspaceValueGates).
  "RoiDef.kind=polygon",
  // Private dataset metadata sidecars (ROW_RANGE_CONTRACT 9.1): see GATED_METADATA_KEYS.
  ...GATED_METADATA_FEATURES.filter((f) => !V11_METADATA_KEYS.some((k) => f === metadataFeature(k))), // the v11 keys are NEW_SINCE_V046RC3
]);

/** Gated fields added AFTER v0.46.0-rc2. rc2 (and every release below) accepts a version-9 file at most, so v9 alone does
 *  not protect these: a file holding one is written as v10 (`WORKSPACE_VERSION_POST_046`), which they all refuse.
 *  FROZEN: v0.46.0-rc3 is released (tagged a9e2ae0b7) and reads v10, so a field gated since must NOT go here. The next gated
 *  field opens a new rung: `WORKSPACE_VERSION_POST_046RC3` (v11), its `NEW_SINCE_` set and `featuresWouldDrop` reader, the
 *  serializer line, and the backend's `WORKSPACE_VERSIONS` (RELEASE.md, "close the .dwk version ladder"). */
export const NEW_SINCE_V046: ReadonlySet<string> = new Set([
  // Bug hunt 26 (B3): a recorded subset range keeps the picked rows (`fitRange.rowIds`); rc2 reads only `{ x?, rows? }`, so a
  // picks-only record opened there replays on the WHOLE data (see FIT_RANGE_ROW_IDS in workspaceValueGates).
  FIT_RANGE_ROW_IDS,
  // A saved box on a plain map: rc2's saved-ROI reader knows only the RSM spaces and drops the entry (see SAVED_ROI_PLAIN_BOX).
  SAVED_ROI_PLAIN_BOX,
  // A saved Time series result that read an X window records `parameters.xRange`; rc2 ignores it and would reopen on every point.
  RESULT_X_RANGE,
  // The Stat marginal bin width and ridgeline colours / legend / x title (ONE object): rc2's sanitizeStatPicks keeps listed keys only
  // (MEASURED: `git show v0.46.0-rc2:frontend/src/lib/plotviewSanitize.ts`), so it drops them and the plot reopens on the named rule.
  "StatPicks.dist2Extra",
  // Pareto mode: v0.46.0-rc2's sanitizeStatPicks drops the unknown mode and both keys. The mode VALUE is gated (STAT_MODE_PARETO),
  // since a count Pareto carries only `paretoSum: false`, which the presence check does not see.
  STAT_MODE_PARETO, "StatPicks.paretoSum", "StatPicks.paretoTable",
]);
//
// NESTED KEY `WorkbookNode.shortName` (a workbook's short name, lib/bookShortName.ts; inside `workbooks[]`): SAFE-DROP, classified by hand against
// `git show v0.46.0:frontend/src/lib/workbooks.ts`. Its sanitizeWorkbooks builds each node from listed keys only (id, name, folderId, order, importedAt,
// originBook, source), so v0.46.0 opens the file with every workbook and sheet and drops the short name on its next save; the long name (`name`)
// is what it shows and keeps. Not gated.
//
// NESTED KEY `FitSpec.recalc` (a saved fit's own recalculation mode, lib/fitRecalcMode.ts; inside `datasets[].fitSpec`): SAFE-DROP, classified by hand against
// `git show v0.46.0:frontend/src/lib/fitSpecParse.ts`: parseFitSpec reads listed keys only (no `recalc`), so v0.46.0 opens the file with every fit and
// its numbers and drops the mode on its next save; that release then follows its project mode, as before the key existed. A fit set to Never
// could be refitted there when its data change: a correct fit of the current data (numbers and curve together), never an old curve beside new numbers.
// Not gated.

/** FROZEN (v0.47.0-v0.49.0 read v11; gated fields added after v0.49.0 are NEW_SINCE_V049 below). Gated fields added AFTER v0.46.0 (rc3 and the final release read v10). They accept a version-10 file at most, so v10 alone
 *  does not protect these: a file holding one is written as v11 (`WORKSPACE_VERSION_POST_046RC3`), which they all refuse. A file
 *  with none of them keeps its version, byte for byte. FROZEN: v0.47.0-v0.49.0 read v11 (RELEASE.md,
 *  "close the .dwk version ladder"); the next gated field needs v12 (NEW_SINCE_V049). The reader is `featuresV046Rc3WouldDrop`
 *  (`workspaceForwardCompatV11.ts`); the backend's `WORKSPACE_VERSIONS` carries 11. */
export const NEW_SINCE_V046RC3: ReadonlySet<string> = new Set<string>([
  // A curve's own rows (`SeriesStyle.rows`, lib/curveRows.ts): v0.46.0 spreads the style and ignores the key (MEASURED: `git show
  // v0.46.0:frontend/src/lib/symbolSanitize.ts`), so it would draw EVERY row of a curve the author limited, and a fit or statistic
  // on it would then read other rows than the file shows. Gated at v11 like the plot window (`PlotView.rowRange`).
  "SeriesStyle.rows",
  CATEGORY_ORDINALS, // a Category axis with something placed by level (P6)
  TOP_X_CURVES, // a curve read on the second (top) X axis: v0.46.0 would draw it against the bottom axis
  TOP_RANGE_AUTO, // a typed top From / To over an autoscaled bottom axis: v0.46.0 drops both and labels the top axis with factor 1
  FILTER_CONDITIONS, // a saved filter with a condition, a switched-off entry or two groups: v0.46.0 would drop or widen it (see FILTER_CONDITIONS)
  // The radar chart: v0.46.0 drops `chart` and would draw the sheet as a polar plot (see PLOT_VIEW.chart).
  "PlotView.chart",
  // A polar plot whose angle column is in radians: v0.46.0 drops `polar` and would read the angles as degrees (see POLAR_RADIANS).
  POLAR_RADIANS,
  // A complex column (W23): see COMPLEX_COLUMN.
  COMPLEX_COLUMN,
  // Cell looks (lib/cellLooks.ts): the sidecar is not sliced with the rows by v0.46.0 (see workspaceMetadataGate.ts).
  ...V11_METADATA_KEYS.map(metadataFeature),
  // A data column that keeps its formula (lib/columnFormulas.ts): v0.46.0 keeps the numbers but would not recalculate them, so an edit there shows stale values.
  "Dataset.colFormulas",
]);

/** Gated fields added AFTER v0.49.0. v0.47.0-v0.49.0 accept a version-11 file, so v11 alone does not protect these: a file
 *  holding one is written as v12 (`WORKSPACE_VERSION_POST_049`), which they all refuse. A file with none of them keeps its
 *  version, byte for byte. NEW_SINCE_V046RC3 is FROZEN (those releases read v11). OPEN: the first release that reads v12 freezes
 *  this set (RELEASE.md, "close the .dwk version ladder"); the next gated field then needs v13. Reader: `featuresV049WouldDrop`
 *  (`workspaceForwardCompatV11.ts`); the backend's `WORKSPACE_VERSIONS` carries 12. */
export const NEW_SINCE_V049: ReadonlySet<string> = new Set<string>([
  // A box / violin plot with columns on a right-hand Y axis (F-967, #1668): see STAT_RIGHT_AXIS. Older releases draw them on the left scale.
  STAT_RIGHT_AXIS,
  // A control chart with a baseline (Phase I rows or a frozen limit set, #1680): older releases re-run with limits from all rows (see RESULT_SPC_BASELINE).
  RESULT_SPC_BASELINE,
  // A Figure Page panel holding a snapshot block (map picture / values table, #1686): older releases save an empty slot (see PAGE_BLOCK).
  PAGE_BLOCK,
  // A Figure Page placed freely (`layout.placement: "free"`, lane feat/figure-page-session): older releases draw and export it as a grid (see PAGE_FREE_PLACEMENT).
  PAGE_FREE_PLACEMENT,
  // Two-source signal recipes carry a row window per sheet, and a Williamson-Hall result a 2θ window over its loaded peaks (2026-12-13):
  // v0.49.0 drops the second sheet's window (whole sheet) and ignores the 2θ window (every loaded peak): see SPECTRAL_SECONDARY, WILLIAMSON_HALL_RECIPE.
  ...V12_RECIPE_FEATURES,
]);

/** Gated fields added AFTER v0.50.0. v0.50.0 accepts a version-12 file at most, so v12 alone does not protect these: a file holding
 *  one is written as v13 (`WORKSPACE_VERSION_POST_050`), which it refuses. NEW_SINCE_V049 is FROZEN (v0.50.0 reads v12). OPEN: the
 *  first release that reads v13 freezes this set (RELEASE.md, "close the .dwk version ladder"); the next gated field then needs v14.
 *  Reader: `featuresV050WouldDrop` (`workspaceForwardCompatV11.ts`); the backend's `WORKSPACE_VERSIONS` carries 13.
 *  ONE ENTRY PER KEY: another lane adding a v13 field adds its own line to this set. */
export const NEW_SINCE_V050: ReadonlySet<string> = new Set<string>([
  // A Figure Page panel pinned to its own rectangle on a grid page (lane feat/page-pin-free-groups): older releases draw it in its cell (see PAGE_PINNED).
  PAGE_PINNED,
  // A Figure Page panel in an X / Y link group: older releases draw every panel on its own range (see PAGE_LINK_GROUP).
  PAGE_LINK_GROUP,
  // A Figure Page with shared axes / one page legend (`layout.sharedAxes`, `layout.pageLegend`): older releases drop the keys and draw each panel with its own numbers, titles and legend.
  PAGE_SHARED_AXES,
  PAGE_LEGEND,
  // A panel window with one panel per channel (`panel.cellChannels`): older releases drop the key and draw every channel of the sheet in each repeated cell (see PANEL_CHANNEL_CELLS).
  PANEL_CHANNEL_CELLS,
  // A several-column histogram drawn side by side (clustered bars, `StatPicks.histSide`): v0.50.0's sanitizeStatPicks drops the key, so the plot would reopen overlaid.
  "StatPicks.histSide",
  // A bar stack that keeps its negatives apart (`SeriesStyle.stackSigned`, lane feat/signed-stacks): older releases keep the key and stack on ONE total, so mixed signs overlap; gated only when a flagged column holds a negative (see STACK_SIGNED).
  STACK_SIGNED,
  // A paired (before-after) plot of three or more columns (`StatPicks.pairedMore`): v0.50.0 drops the key and would reopen the first two columns only, a different picture.
  "StatPicks.pairedMore",
]);

/** The version a file holding one of NEW_SINCE_V061 is written as (the older rungs' constants live in workspace.ts, at its size ceiling). */
export const WORKSPACE_VERSION_POST_061 = 14; // v14: a field v0.61.0 and earlier (they accept v13) drop, NEW_SINCE_V061

/** Gated fields added AFTER v0.61.0. v0.51.0-v0.61.0 accept a version-13 file, so NEW_SINCE_V050 is FROZEN: a file holding one of
 *  these is written as v14 (`WORKSPACE_VERSION_POST_061`), which they all refuse. OPEN until a release reads v14 (RELEASE.md,
 *  "close the .dwk version ladder"). Reader: `featuresV061WouldDrop` (`workspaceForwardCompatV11.ts`); the backend's
 *  `WORKSPACE_VERSIONS` carries 14. */
export const NEW_SINCE_V061: ReadonlySet<string> = new Set<string>([
  // Combine scans with one scale for all cross sections (see COMBINE_OPTIONS): v0.61.0 would recalculate with one scale each.
  ...V14_RECIPE_FEATURES,
]);
