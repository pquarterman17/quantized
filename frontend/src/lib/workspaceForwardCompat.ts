// Forward compatibility of a saved `.dwk` with the released v0.34.0.
//
// v0.34.0 reads a workspace field by field. A field it does not know is either
// carried through untouched on open + save ("kept-by-034") or silently dropped
// ("gated"). A file holding a gated field is written as version 6
// (`WORKSPACE_VERSION_NEW_FEATURES`), which v0.34.0 refuses outright, so a 0.34
// user can neither lose the feature nor overwrite the file without it.
//
// The CLASSIFICATION MAPS below are the ratchet: each is a `Record` over every
// key of a persisted type, so adding a field to the type fails `tsc -b` until the
// field is classified here. "gated" fields are what `featuresV034WouldDrop`
// reports, and `workspaceForwardCompat.test.ts` requires one FEATURES case per
// gated entry and walks a kitchen-sink save so that a new field outside these
// types (a new container) fails too.
//
// Every class was measured, not assumed: a file using each new field was opened
// and re-saved by v0.34.0's own parseWorkspace/serializeWorkspace (the
// `git archive v0.34.0` procedure in `__fixtures__/workspace/README.md`).
// "kept-by-034" means 0.34 keeps the value but does not draw it.
// "derived" means 0.34 DROPS the value, but a NAMED regenerator in this build
// rebuilds the part that matters from data 0.34 keeps, so it does not force v6
// (refusing a whole project over a cache would be worse than redrawing it).
// The one derived field is `FigureDocument.overlays` (gap audit 5 lane C): a
// figure's saved fit curve. 0.34 drops it on open + save but keeps the
// dataset's `fitSpec`; on open this build's regenerator,
// store/overlayRestore.restoreSavedFitOverlay (gap audit 6 lane K), redraws a
// CURVE FIT's curve on the FOCUSED window from those saved parameters. A 0.34
// round trip therefore loses, until the user fits again:
//   * the Curve Fit band (the regenerated curve has none);
//   * the fit in every plot window but the focused one;
//   * every EDITABLE FIGURE's fit (Library figures, Build source figure and
//     Batch Figure Builder output, and the Figure Pages built from them);
//   * fits with no `fitSpec` the regenerator can evaluate: Peak Analyzer (and
//     its fitted background), Quick Fit, equation, ODR, global, bumps and
//     reflectivity curves.
// Measured with the procedure below; the set of derived fields is pinned by
// workspaceForwardCompat.test.ts, so a new one is a deliberate decision.
//
// Report figure blocks store their export request (`ReportFigureBlock.spec`)
// opaquely, in 0.34 too: its `analysis_overlays` flags are kept by 0.34
// (measured), whose backend ignores them (FigureRequest drops unknown keys), so
// a 0.34 render of such a block titles its Y axis the old way. REPORT_FIGURE_SPEC
// records that class.
//
// NESTED KEY `FitSpec.fitRange` (Curve Fit's chosen range; lib/fitTypes.ts): SAFE-DROP, classified by hand
// (FitSpec has no map). v0.45.0's parseFitSpec keeps listed keys only, so it drops `fitRange` on open + save;
// the subset itself stays in `rowIds` (+ fingerprints), which it keeps and replays, so only the range DISPLAY
// ("Edit / rerun" reopening on X 2.5 - 7) is lost, never the rows fitted. Not gated.
//
// NESTED KEY `FitSpec.autoStart` (the `p0` indices the data chose; lib/fitTypes.ts): SAFE-DROP, classified by hand against
// `git show v0.45.0:frontend/src/lib/fitSpecParse.ts`. Its parseFitSpec reads listed keys only and `autoStart` is not one,
// so it drops the indices on open + save and keeps `p0`: a Recalculate there re-sends the recorded start, exactly what
// every release did before the key existed, so only the "guess again on the new data" is lost, never the fit's numbers.
// Not gated, so no new rung (a release that reads the key reads v9 or any older file alike).
//
// NESTED KEY `PeakTable.provenance.fitRange` (Peaks' chosen subset range; lib/peakTable.ts): SAFE-DROP, classified by
// hand against `git show v0.45.0:frontend/src/lib/peakTable.ts`. Its sanitizePeakTable builds `provenance` key by key and
// reads `rowIds` but not `fitRange`, so it drops the range on open + save and still keeps the exact rows fitted; only the
// range DISPLAY ("Edit / Re-fit" reopening on it) is lost, never the subset. Not gated. The Peak analyzer's published
// model-fit table writes the same two provenance keys (`rowIds`, `fitRange`), so the same classification holds.
// NESTED KEY `PeakTable.provenance.ka2` (the tied Kα1 + Kα2 doublet a Peaks fit used, `{ ka1_a, ka2_a, ka2_ratio }`; lib/peakTable.ts): SAFE-DROP, classified by hand and MEASURED by running `sanitizePeakTable` of `git show v0.45.0:`, `v0.55.0:` and `v0.56.0:frontend/src/lib/peakTable.ts` on a table carrying it: all three keep the table and drop the key (they build `provenance` key by key), so a re-save by any of them loses it. WRITTEN ONLY WHEN A DOUBLET WAS USED: a fit without one, and every file saved before the key, is byte-identical.
// What an older release then draws: v0.56.0, the only release that redraws a joint fit on reopen (components/workshops/peaks/peakFitRestore.ts), draws it WITHOUT its Kα2 copies, the curve it drew from any saved table (this build is the one that draws them); v0.55.0 and earlier draw no joint-fit curve from a saved table. The table's numbers are untouched in every release, so no value is wrong, and a file re-saved by v0.56.0 opens here as one saved before the key. Not gated, so no new rung.
//
// NESTED KEYS `metadata.first_plot.why`, `.capped` and `.detail` (column -> "monitor" | "unit", a `capped` count, and the monitor columns' plain-language reason text: why the import's first plot left each column off;
// lib/firstPlot.ts, shown by the plot's "How this was plotted" line, lib/firstPlotSummary.ts): SAFE-DROP. It rides inside the existing
// dataset `metadata`, which every release keeps whole and hides in the Metadata card (`first_plot` is a wiring key), so an older
// reader carries it through untouched and simply never shows the explanation; its own `datasetViewDefaults` reads `of`, `y`, `y2`
// and `log` only, so the plot it draws is identical. A display-only explanation: no wrong value is possible. Not gated.
// NESTED KEYS of `StatPicks.dist2Extra` and the Stat maps: workspaceForwardCompatStat.ts.
//
// NESTED KEY `fitRange` inside a committed result's settings (Baseline subtract, Curve measurements: the subset range the
// result was made over; `AnalysisResult.parameters`, an open map): KEPT. v0.45.0's sanitizeAnalysisResults reads
// `parameters` through its generic `resultValue` (nested objects and arrays survive), so the record round-trips. Not gated.
//
// NESTED KEYS `ColumnProps.width` (a saved column width) and `ColumnProps.format.thousands` / `pattern` plus the kinds `eng` / `percent` / `custom` and the date kinds `date` / `time` / `month` / `weekday` (worksheet display formats; a date kind carries `digits: 0` and a `pattern` from lib/columnTime.ts's closed lists, so no key is new): SAFE-DROP, classified by hand against `git show v0.46.0:frontend/src/lib/columnProps.ts`: its sanitizeColumnProps builds each entry from listed keys only and drops a format whose kind it does not know, so v0.46.0 opens the sheet at the default width and in the automatic number format (a thousands flag on a decimal format is dropped alone; a column formatted as a date shows its seconds-since-1970 number, and a Format conversion has already written that number, so nothing is drawn wrong); layout and display only, never a value, and the neighbouring comment / spec / tags survive. Not gated.
// NESTED KEY `ColumnProps.short` (a column's short name, lib/columnShortNames.ts): SAFE-DROP, classified by hand against `git show v0.46.0:frontend/src/lib/columnProps.ts`:
// its sanitizeColumnProps builds each entry from listed keys only, so v0.46.0 opens the sheet with the letters and drops the name on its next save. A formula
// that was typed with the name is STORED WITH THE COLUMN'S LETTER (resolved when it is added, as col("Long Name") is), so it means the same there: no wrong value,
// nothing lost but the name, and no version step. Not gated.
// NESTED KEYS `ColumnProps.type` ("text" or "mixed": a Text, or Text and numbers, column) and `ColumnProps.missing` (the column's missing-value codes, numbers and words), and the TEXT of a Text cell inside the existing masked-cell sidecar `__quantized_masked_cells` (a non-empty string where a masked cell has its number): SAFE-DROP, classified by hand against `git show v0.46.0:frontend/src/lib/columnProps.ts` and `workspaceDatasetParse.ts`. v0.46.0's sanitizeColumnProps builds each entry from listed keys only, so it drops `type` and `missing` on open and save; it keeps `metadata` whole, so the sidecar stays. What v0.46.0 SHOWS is never a wrong number: a text cell and a code cell are blank in `data.values` (NaN), so it draws a blank where the user's text or code was, and it plots no -9999. A file saved by v0.46.0 after it moved rows is caught by the seal (lib/maskCheck.ts: the check covers text cells too) and the sidecar is dropped with a load warning, so a text is never read against another row. A column holding text cells and no `type` reads as Text and numbers. Not gated.
// NESTED KEY `ColumnProps.part` (a part column of a complex column: `{ of, part }`): SAFE-DROP, classified by hand against `git show v0.46.0:frontend/src/lib/columnProps.ts` (listed keys only, so it is dropped on open and save). It only ever stands beside a complex column, which is GATED (value `ColumnProps.type=complex`, workspaceValueGates.ts, v11): v0.46.0 never reads such a file. A file whose complex column was Split keeps the part columns as plain real columns named Im(Z), |Z|, arg(Z) (deg): static numbers that say what they are. The metadata sidecar `__quantized_imaginary` rides the same gate.
// New values of `connect` (monotone, bspline, segments): SAFE-DROP against v0.46.0, see `connectKinds.ts`.
// NESTED KEYS `AxisFormat.top.step` (the top X axis' tick step), `.digits` (its label decimals) and `.color` (its line, tick and label colour): SAFE-DROP, classified by hand against `git show v0.46.0:frontend/src/lib/axisFormat.ts`: its sanitizeAxisExtras builds `top` from kind, expr, factor, shift, wavelength and title only, so v0.46.0 draws the same top axis with its automatic ticks, label decimals and the bottom axis' colour; every tick label is still the true value of the formula, so nothing is drawn wrong. `top` itself is already gated. Not gated again.
// NESTED KEY `AxisFormat.top.log` (decade ticks on the top X axis, lib/axisTopLog.ts): SAFE-DROP, same measurement as step / digits / color above: v0.46.0 sanitizeAxisExtras builds `top` from known keys only, so it draws the same axis with evenly spaced nice ticks; each label is still the true value of the formula, so nothing is drawn wrong. A typed top From / To over TYPED bottom limits is NOT a key (it is solved into `factor` and `shift`, lib/axisTopDraft.ts, which every release reads); over an autoscaled bottom axis it is `top.rangeFrom` / `rangeTo`, a VALUE GATE (TOP_RANGE_AUTO). A curve own X column on the top axis uses the existing `SeriesStyle.topX` value gate (TOP_X_CURVES). Not gated again.
// NESTED KEY `Shape.look.hk` (a line's bar, square, circle or diamond head): SAFE-DROP, `Shape.look` is dropped whole by v0.46.0's sanitizeShapes; the popup
// writes such a shape as kind "line", so v0.46.0 draws a plain line (git show v0.46.0:frontend/src/lib/plotviewDecor.ts), never an arrowhead where a bar was.
// NEW KINDS `Shape.kind` = polyline / polygon / curve / freehand and the key `Shape.pts` (their points): SAFE-DROP, measured against `git show v0.46.0:frontend/src/lib/plotviewDecor.ts`:
// its sanitizeShapes `continue`s past a shape whose kind is not in its list, so the whole shape is dropped on open + save: never drawn as a line between its ends, no neighbour lost.
// NEW VALUE `RefLine.axis = "y2"` (a line on the second Y axis): SAFE-DROP, measured against `git show v0.46.0:frontend/src/lib/plotviewDecor.ts`: its
// sanitizeRefLines `continue`s past an entry whose axis is neither "x" nor "y", so the line is dropped on open + save, never drawn on the first axis, no neighbour lost.
// NESTED KEYS `color` / `family` / `bold` / `italic` / `rotate` and `frame.width` of an override annotation: SAFE-DROP, see workspaceForwardCompatOverrides.ts.
// EXTENDING (a branch that adds a persisted field):
// 1. tsc names the map to edit; classify the field. "v034" only for fields that
//    existed in v0.34.0 (they will not be new).
// 2. For a new field, measure it against v0.34.0 with the procedure above, then
//    mark it "gated" (lost) or "kept-by-034" (carried through). "derived" (lost,
//    yet no v6) only with a named regenerator over data 0.34 keeps, a test that
//    exercises that regenerator, the real losses listed above, and an entry in
//    the test's pinned DERIVED list -- never as a way around v6.
// 3. For "gated", add the matching FEATURES case in
//    workspaceForwardCompat.test.ts (the test lists any missing one).
// 4. A field on a type with no map here (for example a map 3-D view in the map
//    state, or a new key in a fit spec): add a `Record<keyof T, V034Class>` map,
//    its container in `featuresV034WouldDrop`, and its prefix in the test's
//    CONTAINERS list. Dataset fields (e.g. `hiddenCols`, `frozenCols`) only need
//    an entry in DATASET below: datasets are checked on `doc.datasets[i]`.

import type { AxisFormat } from "./axisFormat";
import type { FigureSpec } from "./api/figures";
import type { ErrorBinding } from "./errorRoles";
import type { FigureDataState, FigureDocument } from "./figureDocument";
import type { PlotView, PlotWindow } from "./plotview";
import type { PointLabels } from "./pointLabels";
import type { DisplayBlock } from "./plotspec2";
import type { RecipeVisual } from "./plotRecipeSchema";
import type { ExportSeriesStyle } from "./publicationStyles";
import type { SeriesStyle } from "./seriesStyleTypes";
import type { Dataset } from "./types";
import { ANNOTATION, ANNOTATION_FRAME, INSET_VIEW, REF_LINE, REGION_SHADE, SHAPE } from "./workspaceForwardCompatDecor"; // labels, shapes, lines, bands, insets
export { ANNOTATION, ANNOTATION_FRAME, INSET_VIEW, REF_LINE, REGION_SHADE, SHAPE };
import {
  FIGURE_OVERRIDES, OVERRIDE_BOX, OVERRIDE_INSET, OVERRIDE_LEGEND, OVERRIDE_REF_LINE, OVERRIDE_REGION_SHADE,
  OVERRIDE_SHAPE, OVERRIDE_SPINES, OVERRIDE_STICK, OVERRIDE_TICKS, REFERENCE_STICK,
} from "./workspaceForwardCompatOverrides"; // the FigureOverrides maps
export type { OvList } from "./workspaceForwardCompatOverrides";
import { STAT_MARKS, STAT_PICKS } from "./workspaceForwardCompatStat";
import { metadataFeaturesOf } from "./workspaceMetadataGate";
import { GATED_METADATA_FEATURES, NEW_SINCE_V038, NEW_SINCE_V041, NEW_SINCE_V045, NEW_SINCE_V046, NEW_SINCE_V046RC3, NEW_SINCE_V049, NEW_SINCE_V050, NEW_SINCE_V061 } from "./workspaceRungSets";
export { NEW_SINCE_V038, NEW_SINCE_V041, NEW_SINCE_V045, NEW_SINCE_V046, NEW_SINCE_V046RC3, NEW_SINCE_V049, NEW_SINCE_V050, NEW_SINCE_V061 }; // the rung sets live in workspaceRungSets.ts
import type { WorkspaceDocKey } from "./workspaceSerialize";
import { checkResultRecipe, checkSignalRecipe, RECIPE_GATED_FEATURES } from "./workspaceRecipeCompat"; // NESTED recipe fields: see its header
import { stackSignedChannels, stackSignedNegative, STACK_SIGNED, categoryOrdinalsOn, CATEGORY_ORDINALS, TOP_RANGE_AUTO, topRangeAutoOn, TOP_X_CURVES, topXCurvesOn, FILTER_CONDITIONS, checkResultRange, checkSavedRois, checkTemplates, checkValueGates, COMPLEX_COLUMN, complexColumnOn, fitRangePicksOn, groupShapesOn, FIT_RANGE_ROW_IDS, FIT_TEMPLATE_ROW_RANGE, RESULT_ROW_RANGE, RESULT_X_RANGE, SAVED_ROI_PLAIN_BOX, SAVED_ROI_POLYGON, STAT_MODE_PARETO, STAT_RIGHT_AXIS, POLAR_RADIANS, RESULT_SPC_BASELINE, PAGE_BLOCK, PAGE_FREE_PLACEMENT, PAGE_PINNED, PAGE_LINK_GROUP, PAGE_SHARED_AXES, PAGE_LEGEND, addPageGates, PANEL_CHANNEL_CELLS, panelChannelCellsOn } from "./workspaceValueGates";

// "safe-drop": v0.34.0 drops the field on open + save, and what is lost is never user data or a view the file
// depends on (sheet protection: only the lock), so it does not gate the file. Pinned in the test (SAFE_DROP).
export type V034Class = "v034" | "gated" | "kept-by-034" | "derived" | "safe-drop";
type Classify<T> = Record<keyof T, V034Class>;

const V = "v034" as const;
const G = "gated" as const;
const K = "kept-by-034" as const;
const D = "derived" as const;
const S = "safe-drop" as const;

export const PLOT_VIEW: Classify<PlotView> = {
  yScale: V, xScale: V, showGrid: V, showLegend: V, legendPos: V, legendXY: V, legendSize: V, legendFrameXY: V,
  legendStatic: V, legendTitle: V, axisLabelOffsets: V, axisLabelStyles: V, plotTemplate: V, showAxisBox: V,
  xReversed: V, stackMode: V, insetMode: V, inset: V, polarMode: V, statMode: V, statHideEmptyLevels: V,
  statShowGroupN: V, statShowSummary: V, statMarks: V, statPicks: V, xLim: V, yLim: V, xStep: V, yStep: V,
  xFmt: V, yFmt: V, y2Fmt: V, plotTitle: V, xAxisLabel: V, yAxisLabel: V, xKey: V, yKeys: V, groupKey: V,
  facetKey: V, y2Keys: V, y2Lim: V, y2Scale: V, y2Step: V, y2AxisLabel: V, refLines: V, annotations: V,
  regionShades: V, shapes: V, seriesStyles: V, seriesLabels: V, errKeys: V, seriesOrder: V, hiddenChannels: V,
  waterfall: V, waterfallDx: V, panelFit: V, pageSetup: V,
  // SAFE-DROP: the parked range, step and titles of the plot a window is not showing (`lib/statAxisFields`). v0.46.0's
  // sanitizer picks known keys, so it drops them on open + save: a file saved while a window shows statistics then reads
  // the STATISTICS titles as the X-Y ones (it never drew them on a statistics plot), nothing else changes.
  axesParked: S, panelViews: S, // panelViews: SAFE-DROP against v0.46.0 (its sanitizePlotView picks known keys, so a page it opens draws Origin's panel values with truthful axes; see lib/panelViews.ts)
  // MEASURED against v0.45.0 (`git show v0.45.0:frontend/src/lib/plotview.ts`): its sanitizePlotView picks known
  // keys, so a window it opens would draw every row. Gated at v9 (NEW_SINCE_V045).
  rowRange: G,
  // MEASURED against v0.45.0 (`git show v0.45.0:frontend/src/lib/plotview.ts`): its sanitizer picks known keys, so a page
  // it opens would draw every row of every panel. Gated at v9 (NEW_SINCE_V045).
  panelRowRanges: G,
  // MEASURED against v0.45.0 (`git show v0.45.0:frontend/src/lib/plotview.ts`): its sanitizer picks known keys, so a
  // window it opens would draw the legend and the title in the template's font. Gated at v9 (NEW_SINCE_V045).
  legendFont: G, titleFont: G,
  // `pie` (the Pie window's options, lib/pieOptions.ts): SAFE-DROP, measured against `git show v0.46.0:frontend/src/lib/plotview.ts`:
  // its sanitizePlotView picks known keys, so it drops the key on open + save. v0.46.0 never saved the pie's picks and draws
  // the plain pie (percent on the slices), so only the options are lost, never data or a neighbour. Not gated.
  pie: S,
  // `waterfallFill` (fill under each waterfall / stacked curve in the plot background, lib/waterfallFill.ts): SAFE-DROP, measured against
  // `git show v0.46.0:frontend/src/lib/plotview.ts`: its sanitizePlotView picks known keys, so it drops the key on open + save and draws the
  // same curves without the fill (the curves in front no longer hide those behind): only a look is lost, never data or a neighbour.
  waterfallFill: S,
  // `plotFrame` (a frame of its own round a single plot's plot area: colour, width; lib/panelFrame.ts): SAFE-DROP, like `panelViews.frame` it rides
  // beside: v0.46.0's sanitizePlotView picks known keys, so it drops the key on open + save and draws the plot without the frame (the axes and the
  // data are as they were); only a look is lost. Not gated.
  plotFrame: S,
  // NEW KEY `legendLook` (the legend box look, left-out rows and row order): SAFE-DROP against `git show v0.46.0:frontend/src/lib/plotview.ts`:
  // its sanitizePlotView picks known keys, so v0.46.0 draws the legend with the preset's look, every row, in drawing order. Not gated.
  legendLook: S,
  // NEW KEY `moreLegends` (the legends after the first): SAFE-DROP against the same file: v0.46.0 opens the file with the first legend only, listing
  // EVERY row (its left-out rows are `legendLook`, dropped the same way); the curves are untouched, only the extra boxes are lost. Not gated.
  moreLegends: S,
  // `polar` (angle direction and zero, spoke step, radius range, step and scale, where the radius labels stand; lib/polarOptions.ts): SAFE-DROP, measured
  // against `git show v0.46.0:frontend/src/lib/plotview.ts`: its sanitizePlotView picks known keys, so it drops the key on open + save and draws
  // the plain polar plot. Every value it holds is an angle or radius the plot's own labels still state truthfully (a different orientation or
  // scale of the same data), never data. The angle's UNIT is deliberately NOT stored: v0.46.0 would read radians as degrees, which no
  // safe-drop can excuse (it needs the next file-version step).
  polar: S,
  // `chart` (radar chart kind + options; lib/chartView.ts): GATED, measured against `git show v0.46.0:frontend/src/lib/plotview.ts`: its sanitizePlotView picks known keys,
  // so it drops the key and keeps `polarMode: true`, and the sheet reopens as an angle-against-radius polar plot (X read as degrees): a different statement
  // about the same numbers. So a file holding it is written as v11 (NEW_SINCE_V046RC3), which v0.46.0 refuses rather than misdraws.
  chart: G,
  layers: G, exchangeXY: G, yAxes: G, yAxisOf: G, seriesRamp: G, overlays: G, pointLabels: G,
};

export const PLOT_WINDOW: Classify<PlotWindow> = {
  id: V, kind: V, title: V, datasetId: V, geometry: V, z: V, winState: V, view: V, ["document"]: V, bg: V, // computed key: not a document write (architecture F1 guard)
  linkGroup: V, snapshot: V, pinned: V, panel: V,
  linkYGroup: G,
  // `pageId` (the Origin page a map or plot window shows, lib/mapPageView.ts, lib/originSamePage.ts): SAFE-DROP, measured against
  // `git show v0.46.0:frontend/src/lib/plotWindows.ts`: sanitizePlotWindows builds each window key by key and has no
  // `pageId`, so v0.46.0 drops it on open + save. Its map window then reads the matrix's own look (a plainer map, as
  // before the key existed; the matrix books are carried in the file), never other data; a plot window draws the same. Not gated.
  pageId: S,
};

// 0.34's sanitizePlotView passes `seriesStyles` through as an unchecked cast,
// so every new per-series key survives a 0.34 open + save (measured).
export const SERIES_STYLE: Classify<SeriesStyle> = {
  color: V, width: V, line: V, marker: V, markerSize: V, markerShape: V, fill: V, colorBy: V, colormap: V,
  step: V, logOffset: V, bars: V, explicit: V, stack: K, float: K, rowStates: K,
  markerFill: K, markerKind: K, markerEdgeWidth: K, markerInterior: K, jitterX: K, jitterY: K, markerEdge: K, markerFillColor: K, markerAlpha: K, markerEvery: K, rampRank: K, errorBar: K, originPt: K, // kept like every key (0.34 casts the map; ignores it, plainer)
  sizeBy: K, sizeRange: K, colorScale: K, sizeMin: K, sizeMax: K, sizeScale: K, vectors: K, dropLines: K, connect: K, rug: K, rugLength: K, rugOpacity: K, xOffset: K, yOffset: K, xFactor: K, yFactor: K, topX: K, // topX: kept AND ignored by v0.46.0, which would draw the curve on the bottom axis: a VALUE GATE (TOP_X_CURVES), see workspaceValueGates.ts. wave 53 offsets (lib/curveOffsets.ts): v0.46.0 keeps and ignores them
  symbolGap: K, lineFront: K, doubleLine: K, lineAlpha: K, dash: K, doubleKind: K, stackTotal: K, markerText: K, markerTextSize: K, markerTextColor: K, markerTextBold: K, markerTextFont: K,
  hist: K, // F-255: v0.46.0-rc3 copies the style (cleanSymbols spreads it), so a reader draws the raw Y as an ordinary series, never widening data
  markerTextFrom: K, // v0.45.0's cleanSymbols copies the style and drops only invalid known keys (measured by reading it)
  fillColor: K, fillGradient: K, fillAlpha: K, fillPattern: K, patternColor: K, patternWidth: K, patternGap: K, edgeColor: K, edgeWidth: K, barWidth: K, fillBase: K, stackPercent: K, stackSigned: K, barSide: K, barGap: K, barValue: K, barValueFmt: K, barValueDigits: K, barValueSize: K, barValueColor: K, barValueTurn: K, barValueShare: K, barValueOrigin: K,  dropColor: K, dropWidth: K, dropDash: K, dropEvery: K, rows: G, labels: K, // wave 53 `labels` (per-curve point labels): v0.46.0 spreads the style and ignores the key, so its plot shows the plot-wide labels of the file, or none: never a wrong label, nothing lost; wave 53 drop line look: v0.46.0 spreads the style (cleanSymbols) and draws the plain dotted drop line in the curve's colour: nothing wrong, nothing lost; // wave 52 (fillBase ... barGap): v0.46.0 spreads the style too and draws the fill to zero, a plain stack of true values, bars overlapping as before: nothing wrong, nothing lost. Wave 50 look of a bar / area: v0.46.0's cleanSymbolStyles + cleanLineStyles spread the style (`git show v0.46.0:frontend/src/lib/symbolSanitize.ts`), so kept and ignored; `color` still draws the bar; F-1270 `barValueOrigin` is a separate key from `barValue`: a release without it draws no label, nothing wrong, nothing lost
};

// The point-label setting (`PlotView.pointLabels`). v0.41.0 reads a `{ key, mode, topN }` label and its
// sanitizer drops every other key, so a text-column source (`text`, picked by name, with `key: -1`) would reopen
// there as OFF, and `avoid` would be lost: both gated, so a file holding one is written as v8.
export const POINT_LABELS: Classify<PointLabels> = { key: V, mode: V, topN: V, avoid: G, text: G };

export const AXIS_FORMAT: Classify<AxisFormat> = {
  mode: V, digits: V, divide: V, minor: V, ticks: V, size: V, base: V, breaks: V,
  prob: G, custom: G, cross: G, reverse: G, equal: G, anchor: G, rotate: G, offset: G, grid: G, top: G, prefix: G, suffix: G, divideMark: G,
  // `breakLook` (break gap / share / step, "one axis" on X): SAFE-DROP vs v0.46.0's sanitizeAxisExtras (known keys only): a Y break draws today's gap and
  // scale (same true tick labels), an X break reads as the plain axis (its activeBreaks never breaks X); nothing is drawn wrong.
  breakLook: S, thousands: S, percent: S, pattern: S, recipOffset: S, category: S, labelFrom: S, // the last three: SAFE-DROP vs v0.46.0, reasoning in lib/axisNumberLook.ts
  includeZero: S, // `false` only (lib/barZeroOff.ts): v0.50.0 draws the earlier range rule (zero only when the bars spread) on screen AND export, which IS the picture "off" asks for, so a reader draws it right; it keeps no preference (a resave there forgets it). Not gated: no v13 rung.
  lines: S, // item 54 (lib/axisLines.ts): v0.46.0's sanitizeAxisExtras copies known keys only, so it draws the plain axis line and ticks; SAFE-DROP. The new AxisGrid keys (width, minor*) are SAFE-DROP the same way (nested, hand-classified).
};

// Publication (export) styles ARE sanitized by 0.34: new keys are dropped.
export const EXPORT_SERIES_STYLE: Classify<ExportSeriesStyle> = {
  color: V, width: V, line: V, marker: V, marker_size: V, marker_shape: V, fill: V, color_by: V, colormap: V,
  step: V, bars: V, stack: G, legend: V, colorDerived: V, float: G, skip_rows: S, // skip_rows: wire only, never saved
  marker_fill: G, error_cap: G, error_width: G, error_color: G, error_band: G, error_box: G, stack_total: G, marker_edge: G, marker_face: G,
  marker_alpha: G, marker_every: G, ramp_rank: G, size_by: G, size_range: G, color_scale: S, size_min: S, size_max: S, size_scale: S, drop_lines: G, connect: G, rug: G, rug_length: G, rug_opacity: G,
  symbol_gap: G, line_front: G, double_line: G, line_alpha: S, marker_kind: S, marker_edge_width: S, marker_interior: S, jitter_x: S, jitter_y: S, marker_text_color: S, marker_text_bold: S, marker_text_font: S, dash: S, double_kind: S, marker_text: G, marker_text_size: G, marker_text_from: G, fill_color: S, fill_alpha: S, fill_pattern: S, pattern_color: S, pattern_width: S, pattern_gap: S, edge_color: S, edge_width: S, bar_width: S, fill_base: S, stack_percent: S, bar_side: S, bar_gap: S, bar_value: S, bar_value_fmt: S, bar_value_digits: S, bar_value_size: S, bar_value_color: S, bar_value_turn: S, bar_value_share: S, bar_value_origin: S, drop_color: S, drop_width: S, drop_dash: S, drop_every: S, // wave 53 drop look: v0.46.0 lists keys (it reads drop_lines only) so the plain drop line returns; // wave 50 and 52 SAFE-DROP: v0.46.0's sanitizeExportSeriesStyles reads listed keys only (`git show v0.46.0:frontend/src/lib/publicationStyles.ts`): the bar reopens in its colour, no data lost; file stays v10
};

// The canonical figure document: a window's `document`, an editable figure.
// A document's error binding (`bindings.errors[]`). 0.34's `errorBindings`
// rebuilds each element from channel/target/axis/side alone, so the Origin-apply
// marker is dropped on open + save (measured the same way). The bar itself
// survives; only the next Origin apply would then take it for the user's, so a
// file holding a marker is written as version 6.
export const ERROR_BINDING: Classify<ErrorBinding> = { channel: V, target: V, axis: V, side: V, origin: G };

// A figure's data state. `frozenAt` is when the snapshot was taken: v0.45.0's sanitizer rebuilds `{ mode, snapshot }`
// and drops it (measured by reading `git show v0.45.0:frontend/src/lib/figureDocument.ts`). The snapshot itself survives,
// so only the Library's "frozen on <date>" is lost: display provenance, not user data and not a view the file depends
// on, hence safe-drop and no v9 gate. The same rule as Dataset.protectedSheet; the set is pinned in the test.
export const FIGURE_DATA_STATE: Classify<FigureDataState> = { mode: V, snapshot: V, frozenAt: S };

export const FIGURE_DOCUMENT: Classify<FigureDocument> = {
  schema: V, version: V, id: V, name: V, bindings: V, data: V, plot: V, output: V, publication: V,
  overlays: D,
};

/** Export-request keys a report figure block's opaque `spec` gained since 0.34. */
export const REPORT_FIGURE_SPEC: Partial<Record<keyof FigureSpec, V034Class>> = { analysis_overlays: K };

// NEW REPORT BLOCK KEY `ReportFigureBlock.source` (lib/report.ts; audit 2.4 "Add to report" from a map or a result chart): KEPT-BY-OLDER, classified by hand against `git show v0.46.0:frontend/src/lib/report.ts`.
// Its isBlock() checks a figure block's `name` only and sanitizeReports passes the block through as the same object (it only
// strips a malformed `spec`), so the key and the block's `image` / `spec` / caption survive open + save, and the figure
// still draws (a map as its PNG snapshot, a chart from its own spec). Nothing is dropped, so no rung and no gate. The
// source_refs kind "analysis-result" is free text, carried as is.

export const DISPLAY_BLOCK: Classify<DisplayBlock> = { series: V, order: V, labels: V, ramp: G };

export const RECIPE_VISUAL: Classify<RecipeVisual> = {
  mark: V, xScale: V, yScale: V, y2Scale: V, xRange: V, yRange: V, y2Range: V, xFmt: V, yFmt: V, y2Fmt: V,
  axisBreaks: V, refLines: V, showLegend: V, legendPos: V, legendXY: V, legendSize: V, legendTitle: V,
  legendStatic: V, stackMode: V, waterfall: V, waterfallDx: V, plotTemplate: V, seriesStyles: V, seriesLabels: V,
  seriesOrder: V, hiddenChannels: V, decorations: V, compositionKind: V,
  yAxes: G, yAxisOf: G, legendFrameXY: S, // S: an older release applies the recipe with the legend at its corner
};

import { MAP_ANNOTATION, MAP_VIEW, RECIPE_MAP_VIEW } from "./workspaceForwardCompatMap"; // map views and a recipe's map view
export { MAP_ANNOTATION, MAP_VIEW, RECIPE_MAP_VIEW };

export const DATASET: Classify<Dataset> = {
  id: V, name: V, data: V, raw: V, corrections: V, bgRef: V, fitSpec: V, peakTable: V, reflFits: V, notes: V,
  tags: V, group: V, folderId: V, order: V, formulas: V, formulaErrors: V, derivedFrom: V, analysisRecipe: V,
  channelRoles: V, columnDesignations: V, errorRoles: V, importedAt: V, channelTypes: V, excludedRows: V,
  filter: V, pending: V, source: V, versionOf: V, workbookId: V,
  // Session-only (lazy-book install counter): never serialized, so 0.34 is unaffected.
  installEpoch: K, cellFormulaErrors: K, dirtyCells: K, heldSource: K, // never serialized under these names (heldSource is written as `source`)
  linkedCurves: G, rowStyle: G, columnProps: G, hiddenCols: G, frozenCols: G, cellRules: G, colFormulas: G, frozenRows: S, labelRows: S, // labelRows (lib/labelRowsView.ts): view only, names of kinds and no column numbers; v0.46.0 keeps the metadata and draws the default header, nothing wrong, nothing lost. // frozenRows (lib/cellMask.ts): view only, an older release shows the rows unfrozen
  protectedSheet: S, filterHide: S, // protectedSheet (lib/sheetProtection.ts): an older release loses only the lock. filterHide (lib/datafilter.ts), measured vs v0.46.0: its parser reads listed keys, so it keeps the filter and greys the rows as ever; only the tick is lost
};

// Top-level `.dwk` keys added after v0.34.0. 0.34's parseWorkspace builds its
// result field by field, so an unknown top-level key is dropped on open + save
// (measured: its parse and serialize name every key and have no
// `savedRecodeMappings`): a saved Recode mapping would be lost, so it is gated.
// `windowLayout` (WORKSPACE_LAYOUT_PLAN P0) likewise: measured against
// `git archive v0.41.0`, whose parseWorkspace + serializeWorkspace dropped it
// from a v4 and a v7 file alike (and refused a v8 one), so it is gated and new
// since v0.41 (NEW_SINCE_V041 below).
// NEW WINDOW `tool:origin-review` inside `windowLayout` (the Origin migration review's window, lib/windowLayout/toolCatalog):
// SAFE-DROP. A layout is only ever read by a release that reads `windowLayout` at all, and one that predates this tool id
// drops the unknown `tool:` placement with a "not a tool this version has" warning (sanitizeWindowLayout's toolIds), the same
// path every unknown tool takes. Nothing but the window's place is lost: the review itself is session-only (never saved;
// lib/workflowWorkspace), and the issue state it shows lives in `originFidelity` / `originFigures`, which that release keeps.
// Display-only, so no new rung and no gate.
//
// THE LADDER RULE: each rung's NEW_SINCE set holds the gated fields its release
// range would drop. Once a release that reads the top rung ships, that rung's set
// is FROZEN and a new gated field needs a new rung (see NEW_SINCE_V045).
// (Top-level keys 0.34 already carried are not listed.)
//
// The map is TYPED over every `WorkspaceDoc` key v0.34.0 did not have, so a new
// top-level key fails `tsc -b` until it is classified here (it used to list two
// keys by hand, and `ternaryFigures` slipped past it: a v0.34-v0.41 open + save
// silently dropped a project's ternary settings).
// A new key's gated entry (`Workspace.<key>`) goes in the top rung; NEW_SINCE_V046 is frozen since v0.46.0-rc3 (open v11).
/** The top-level `WorkspaceDoc` keys v0.34.0 already had. MEASURED: the keys of
 *  `interface WorkspaceDoc` in `git show v0.34.0:frontend/src/lib/workspaceSerialize.ts`.
 *  Do not add to it for a new key; classify the key below instead. */
export const V034_TOP_KEYS = [
  "format", "version", "savedAt", "datasets", "folders", "workbooks", "activeId", "selectedIds", "expandedFolders",
  "originFigures", "originFidelity", "smartFolders", "reports", "analysisResults", "analysisResultCatalogVersion",
  "pipeline", "recalcMode", "figureDocs", "editableFigures", "pages", "plotWindows", "focusedWindowId",
  "toolWindowLayout", "savedPlotSpecs", "techniqueViewMemory", "savedRois", "mapViews", "quickPlotTemplates",
  "librarySelection", "workbookLastChild", "expandedWorkbookIds", "collections", "savedSampleProfiles",
  "visibleDetailsColumns", "plotRecipes", "customFitModels", "analysisTemplates",
] as const;
type NewTopKey = Exclude<WorkspaceDocKey, (typeof V034_TOP_KEYS)[number]>;
export const WORKSPACE_TOP: Classify<Record<NewTopKey, unknown>> = {
  savedRecodeMappings: G, windowLayout: G, ternaryFigures: G, namedRanges: G,
  // `windowPages` (each window's Origin page reference, lib/workspaceWindowPages.ts): SAFE-DROP, measured against
  // `git show v0.46.0-rc2:frontend/src/lib/workspace.ts` + `workspaceSerialize.ts`: parseWorkspace reads top-level keys one by one and
  // serializeWorkspace names every key, neither has `windowPages`, so rc2 drops it on open + save. Each window keeps its own saved view, so
  // only the page (rebuilt from the saved figure entries and datasets) is lost, exactly as before the key existed; nothing is replayed more
  // widely. Not gated, so no v10 rung entry.
  windowPages: S,
  // `pageDraft` (the open Figure Page session, lib/pageDraft.ts): SAFE-DROP. A release without the key reads top-level keys one by one and
  // names every key it writes (as for `windowPages` above), so it drops the draft on open + save: the unsaved work is lost as it was before
  // the key existed, and nothing is drawn differently (saved pages, figures and windows are separate keys). Not gated: no rung.
  pageDraft: S,
  projectNotes: S, projectComment: S, resultsLog: S, // SAFE-DROP, measured against v0.46.0: the reasoning is in lib/projectNotes.ts's header
};

/** Every classification map by type name (the test's ratchet reads this). */
export const CLASSIFICATIONS: Readonly<Record<string, Readonly<Record<string, V034Class>>>> = {
  PlotView: PLOT_VIEW,
  PlotWindow: PLOT_WINDOW,
  SeriesStyle: SERIES_STYLE,
  AxisFormat: AXIS_FORMAT,
  Workspace: WORKSPACE_TOP,
  ExportSeriesStyle: EXPORT_SERIES_STYLE,
  DisplayBlock: DISPLAY_BLOCK,
  RecipeVisual: RECIPE_VISUAL,
  Annotation: ANNOTATION,
  AnnotationFrame: ANNOTATION_FRAME,
  Shape: SHAPE,
  RefLine: REF_LINE,
  RegionShade: REGION_SHADE,
  InsetView: INSET_VIEW,
  StatMarks: STAT_MARKS,
  StatPicks: STAT_PICKS,
  PointLabels: POINT_LABELS,
  MapAnnotation: MAP_ANNOTATION,
  FigureOverrides: FIGURE_OVERRIDES,
  OverrideShape: OVERRIDE_SHAPE,
  OverrideRefLine: OVERRIDE_REF_LINE,
  OverrideRegionShade: OVERRIDE_REGION_SHADE,
  OverrideInset: OVERRIDE_INSET,
  ReferenceStick: REFERENCE_STICK,
  OverrideStick: OVERRIDE_STICK,
  OverrideLegend: OVERRIDE_LEGEND,
  OverrideTicks: OVERRIDE_TICKS,
  OverrideSpines: OVERRIDE_SPINES,
  OverrideBox: OVERRIDE_BOX,
  MapViewState: MAP_VIEW,
  RecipeMapView: RECIPE_MAP_VIEW,
  Dataset: DATASET,
  FigureDocument: FIGURE_DOCUMENT,
  FigureDataState: FIGURE_DATA_STATE,
  ErrorBinding: ERROR_BINDING,
};

/** The gated features in `doc` that v0.35-v0.38 would lose (see NEW_SINCE_V038). */
export function featuresV038WouldDrop(doc: unknown): string[] {
  return featuresV034WouldDrop(doc).filter((f) => NEW_SINCE_V038.has(f));
}

/** The gated features in `doc` that v0.39-v0.41 would lose (see NEW_SINCE_V041). */
export function featuresV041WouldDrop(doc: unknown): string[] {
  return featuresV034WouldDrop(doc).filter((f) => NEW_SINCE_V041.has(f));
}

/** The gated features in `doc` that v0.42-v0.45 would lose (see NEW_SINCE_V045). */
export function featuresV045WouldDrop(doc: unknown): string[] {
  return featuresV034WouldDrop(doc).filter((f) => NEW_SINCE_V045.has(f));
}

/** The gated features in `doc` that v0.46.0-rc2 and earlier would lose (see NEW_SINCE_V046, frozen since v0.46.0-rc3). */
export function featuresV046WouldDrop(doc: unknown): string[] {
  return featuresV034WouldDrop(doc).filter((f) => NEW_SINCE_V046.has(f));
}

/** A field value v0.34.0 drops although the field itself is a v0.34 one. */
export const GATED_VALUES: readonly string[] = ["AxisFormat.base=2", STACK_SIGNED, "Shape.kind=measure", "OverrideShape.kind=measure", "Map3dView.ext", "Map3dView.kind=bars_vectors", "PlotOverlays.groupShapes", CATEGORY_ORDINALS, TOP_X_CURVES, TOP_RANGE_AUTO, FILTER_CONDITIONS, COMPLEX_COLUMN, RESULT_ROW_RANGE, FIT_TEMPLATE_ROW_RANGE, FIT_RANGE_ROW_IDS, RESULT_X_RANGE, SAVED_ROI_POLYGON, SAVED_ROI_PLAIN_BOX, STAT_MODE_PARETO, STAT_RIGHT_AXIS, POLAR_RADIANS, RESULT_SPC_BASELINE, PAGE_BLOCK, PAGE_FREE_PLACEMENT, PAGE_PINNED, PAGE_LINK_GROUP, PAGE_SHARED_AXES, PAGE_LEGEND, PANEL_CHANNEL_CELLS, ...RECIPE_GATED_FEATURES, ...GATED_METADATA_FEATURES];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const present = (v: unknown): boolean =>
  v !== undefined && v !== null && v !== false && !(Array.isArray(v) && !v.length) && !(isObj(v) && !Object.keys(v).length);
const gatedOf = (m: Readonly<Record<string, V034Class>>): string[] => Object.keys(m).filter((k) => m[k] === "gated");
const GATED: Record<string, string[]> = Object.fromEntries(Object.entries(CLASSIFICATIONS).map(([t, m]) => [t, gatedOf(m)]));

const FALSE_ONLY = new Set(["Annotation.dot", "AxisFormat.divideMark"]);

function checkType(o: unknown, type: string, found: Set<string>): void {
  if (!isObj(o)) return;
  for (const k of GATED[type]) {
    // `dot: false` and `divideMark: false` are the only values that carry information (absent = shown).
    if (FALSE_ONLY.has(`${type}.${k}`) ? o[k] === false : present(o[k])) found.add(`${type}.${k}`);
  }
  checkValueGates(o, type, found);
}

function checkDocument(d: unknown, found: Set<string>): void {
  checkType(d, "FigureDocument", found);
  const errors = isObj(d) && isObj(d.bindings) ? d.bindings.errors : undefined;
  for (const b of Array.isArray(errors) ? errors : []) checkType(b, "ErrorBinding", found);
}

/** The gated features (`Type.field`) in a serialized `.dwk` document: what
 *  v0.34.0 would lose on open + save. Empty for a file 0.34 reads in full. */
export function featuresV034WouldDrop(doc: unknown): string[] {
  const found = new Set<string>();
  if (!isObj(doc)) return [];
  checkType(doc, "Workspace", found);
  // Typed containers, by path. Dataset cells (`data`/`raw`) are never walked; only their metadata KEYS are read.
  const datasets = Array.isArray(doc.datasets) ? doc.datasets : [];
  for (const d of datasets) { checkType(d, "Dataset", found); for (const f of metadataFeaturesOf(d)) found.add(f); if (complexColumnOn(d)) found.add(COMPLEX_COLUMN); }
  for (const r of Array.isArray(doc.analysisResults) ? doc.analysisResults : []) { checkResultRange(r, found); checkResultRecipe(r, found); }
  checkSavedRois(doc.savedRois, found);
  addPageGates(doc.pages, found);
  checkTemplates(doc.analysisTemplates, found);
  for (const w of Array.isArray(doc.plotWindows) ? doc.plotWindows : []) {
    checkType(w, "PlotWindow", found);
    if (panelChannelCellsOn(w)) found.add(PANEL_CHANNEL_CELLS);
    if (isObj(w)) checkDocument(w.document, found);
  }
  for (const f of Array.isArray(doc.editableFigures) ? doc.editableFigures : []) checkDocument(f, found);
  for (const s of Array.isArray(doc.savedPlotSpecs) ? doc.savedPlotSpecs : []) {
    if (isObj(s) && isObj(s.spec)) checkType(s.spec.display, "DisplayBlock", found);
  }
  if (isObj(doc.mapViews)) for (const m of Object.values(doc.mapViews)) checkType(m, "MapViewState", found);
  for (const r of Array.isArray(doc.plotRecipes) ? doc.plotRecipes : []) if (isObj(r)) checkType(r.map, "RecipeMapView", found);
  // Views, recipe visuals, axis formats and export style arrays live in many
  // containers (windows, figure documents, recipes, pages): found by shape.
  const signedChannels = new Set<number>(); // signed bar stacks seen in any view: gated below when their data holds a negative
  const visit = (v: unknown, key: string): void => {
    if (Array.isArray(v)) {
      if (!v.length || typeof v[0] !== "object") return; // cells / numbers: nothing to find
      if (key === "seriesStyles") for (const st of v) checkType(st, "ExportSeriesStyle", found);
      if (key === "annotations") for (const a of v) checkType(a, "Annotation", found);
      if (key === "shapes") for (const sh of v) checkType(sh, isObj(sh) && "id" in sh ? "Shape" : "OverrideShape", found); // wire shapes carry no id
      for (const x of v) visit(x, key);
      return;
    }
    if (!isObj(v)) return;
    checkSignalRecipe(v, found);
    if ("seriesStyles" in v && "yFmt" in v) checkType(v, "mark" in v && "axisBreaks" in v ? "RecipeVisual" : "PlotView", found);
    if (key === "xFmt" || key === "yFmt" || key === "y2Fmt") checkType(v, "AxisFormat", found);
    if (topXCurvesOn(v)) found.add(TOP_X_CURVES);
    for (const c of stackSignedChannels(v)) signedChannels.add(c);
    if (topRangeAutoOn(v)) found.add(TOP_RANGE_AUTO);
    if (isObj(v.xFmt) && categoryOrdinalsOn(v)) found.add(CATEGORY_ORDINALS); // P6: positions v0.46.0 would draw as values
    if (key === "overlays" && groupShapesOn(v)) found.add("PlotOverlays.groupShapes");
    if (key === "fitRange" && fitRangePicksOn(v)) found.add(FIT_RANGE_ROW_IDS);
    if (key === "statPicks") checkType(v, "StatPicks", found);
    if (key === "pointLabels") checkType(v, "PointLabels", found);
    if (key === "statMarks") for (const m of Object.values(v)) checkType(m, "StatMarks", found); // one per mode
    for (const [k, x] of Object.entries(v)) visit(x, k);
  };
  for (const [k, x] of Object.entries(doc)) {
    if (k === "datasets") {
      for (const d of datasets) if (isObj(d)) for (const [dk, dx] of Object.entries(d)) if (dk !== "data" && dk !== "raw") visit(dx, dk);
    } else visit(x, k);
  }
  if (signedChannels.size && stackSignedNegative(datasets, signedChannels)) found.add(STACK_SIGNED);
  return [...found].sort();
}

// NESTED KEY `TernaryField.look` (the ternary field's palette name and reversal; lib/ternaryProject.ts): SAFE-DROP, classified by hand
// against `git show v0.46.0:frontend/src/lib/ternaryProject.ts`. Its sanitizeTernaryField builds the field key by key and reads no
// `look`, so v0.46.0 drops it on open + save and draws the figure with `cmap` (viridis unless the file names another of the four),
// the neighbours (kind, levels, lines, Z range, path style) kept. Never a wrong value. Not gated; `ternaryFigures` is gated already.
