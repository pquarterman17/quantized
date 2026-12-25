// Stage copy/export's entry point into the publication path — extracted from
// lib/figureSpec.ts (BUG-016 round 5, review F9) when that module reached one
// line of headroom under the repo's 500-line ceiling. The seam is the one the
// module header there already describes: `figureSpec.ts` BUILDS a spec from a
// view or from a canonical document, and this file decides WHICH of the two a
// Stage command should get. Nothing else moved with it.
//
// Imported directly by its callers (`lib/copyFigureCommand.ts`,
// `lib/exportFigureCommand.ts`) rather than re-exported from `figureSpec.ts`:
// this module imports that one, so a barrel there would close a cycle and put
// the Stage routing into the graph of every importer of the builders.

import { withImportedTitle } from "./importedTitle";
import { emptyGraphReason } from "./linkedCurvesLite";
import type { FigureSpec } from "./api/figures";
import type { StoreGet } from "./exportActive";
import { exportPeakOverlay } from "./exportPeakMarkers";
import { exportPrefs } from "./exportPrefs";
import { buildFigureSpec, buildFigureSpecFromDocument, liveFigureView, type FigureRenderOpts } from "./figureSpec";
import { figureDocumentToPlotView } from "./figureDocument";
import { windowRampApplies } from "./seriesRampImpl";
import { drawnOverlayLabels, placeAnalysisOverlays } from "./figureSpecOverlays";
import { effectiveChannels } from "./plotdata";
import { getPlots2Mode } from "./plots2Mode";
import { getPolarMapMode } from "./polarMapMode";
import { buildPolarFigureSpec } from "./polarFigureSpec";
import { buildRadarFigureSpec } from "./radarFigureSpec";
import { buildSmithFigureSpec } from "./smithFigureSpec";
import { windowCyclesSeriesStyles } from "./seriesStyleCycle";
import type { Dataset } from "./types";
import { readLiveWaterfallSpan } from "./waterfallOffset";
import { windowTickHints, withLiveTickHints } from "./liveTickStepsSpec";
import { withLiveLegendCorner } from "./liveLegendCorner";
import { withPanelLayers } from "./layerPanelsSpec";

/** Stage copy/export entry point (F2.5b). Every Stage command that renders
 *  "the active dataset" (Copy figure, Copy figure (vector), Export figure…)
 *  must derive from the SAME canonical document the focused plot window
 *  carries, per F2.5's contract — not reassemble a reduced spec from the
 *  live `PlotView` singleton, which cannot represent grouping, axis breaks,
 *  or publication overrides/series styles at all (see the module header).
 *
 *  Routes through `buildFigureSpecFromDocument` when the FOCUSED window is a
 *  `kind:"plot"` window (the only kind `focusedWindowId` ever names — see
 *  `PlotWindow`'s doc in lib/plotview.ts) whose document is either:
 *   - bound to `ds`, the resolved active dataset every Stage command already
 *     exports (the common case: `AppState.activeId` is documented to always
 *     equal the focused window's bound dataset), or
 *   - frozen — a frozen document ignores whatever dataset is passed
 *     (`resolveFigureDocumentData` renders its own snapshot regardless) and
 *     is reachable here via `openEditableFigure` opening a frozen editable
 *     figure into a window; F3.6's page-panel "window" branch already routes
 *     a frozen-or-live window document through this same adapter
 *     unconditionally, so this matches established precedent.
 *
 *  Falls back to `buildFigureSpec` (the live-view builder) otherwise:
 *   - no focused window, the focused window isn't `kind:"plot"`, or it has no
 *     document yet — none of these should occur for a FOCUSED Stage window in
 *     practice (every real window has carried a document since F1, and only a
 *     `kind:"plot"` window can hold focus), but the fallback is the safe
 *     response to an invariant violation, not a crash. `buildFigureSpec` is
 *     reached ONLY through this fallback in production (grep) — a test that
 *     calls it directly, as round 3's own new test did, exercises this rare
 *     branch, not the `buildFigureSpecFromDocument` route real exports take
 *     (exactly how round 3 marked a group_col degrade "closed" on a branch
 *     users do not reach — round 4 review);
 *   - a LIVE document whose `bindings.datasetId` disagrees with `ds.id` —
 *     the one case this guard actively defends: `exportActive` resolves
 *     `ds` from `activeId` BEFORE an async `resolveDataset()`, during which
 *     the user can refocus to a different window bound to a different
 *     dataset; falling back keeps the export honest to `ds` rather than
 *     silently pairing the new focus's styling with the old dataset.
 *
 *  `o`'s dialog/copy-default choices always win over anything saved on the
 *  document — every field `FigureRenderOpts` carries maps directly onto
 *  `FigureDocumentRenderOpts`, a superset. `filename: null` keeps the
 *  dataset stem naming the file (Stage's existing convention), never the
 *  document's own saved output filename. `extra.transparent` is applied
 *  LAST, after either builder runs, so a caller's transparency preference
 *  (Copy figure's `copyFigureTransparent`) wins even on the fallback path,
 *  matching this function's callers' pre-F2.5b behavior of spreading it
 *  onto the built spec themselves. */
export const PLOTS2_EXPORT_REFUSAL =
  "This graph has its own Export: use the Export button above its preview (go back to the XY plot to export that).";
/** The polar MAP (UX menus audit M1) is the same kind of view: server-rendered, with its own Export. */
export const POLAR_MAP_EXPORT_REFUSAL =
  "The polar map has its own Export: use the Export button above its preview (go back to the XY plot to export that).";

export function buildStageFigureSpec(
  s: StoreGet,
  ds: Dataset,
  stem: string,
  o: FigureRenderOpts,
  extra: { transparent?: boolean; onDroppedOverlays?: (labels: string[]) => void; onLeftOut?: (note: string) => void; noTickHints?: boolean } = {},
): FigureSpec {
  const st = s();
  const empty = emptyGraphReason(ds);
  if (empty) throw new Error(empty); // nothing to render; the export entries toast it
  // A G15 view (parallel / hexbin / KDE / Pareto / Bland-Altman) keeps its picks in the
  // lazy Plots2 Stage, which no store holds, so this builder cannot reproduce it: refuse
  // (the export entries toast the message) rather than export the wrong, XY figure.
  if (getPlots2Mode()) throw new Error(PLOTS2_EXPORT_REFUSAL);
  // Stat mode never gets here when the stat stage is mounted: its commands route to the
  // stage's own export first (lib/statFigureCommands.ts); otherwise screenOnlyExport asks.
  // The polar canvas (PlotStage's first early return) exports as a polar figure, never as XY.
  if (st.polarMode && getPolarMapMode()) throw new Error(POLAR_MAP_EXPORT_REFUSAL);
  if (st.polarMode) {
    const polar = st.chart?.kind === "smith" ? buildSmithFigureSpec(st, ds, stem, o) : st.chart?.kind === "radar" ? buildRadarFigureSpec(st, ds, stem, o) : buildPolarFigureSpec(st, ds, stem, o);
    return extra.transparent === undefined ? polar : { ...polar, transparent: extra.transparent };
  }
  const focused = st.windowsForSave().find((w) => w.id === st.focusedWindowId);
  const document = focused && focused.kind === "plot" ? focused.document : undefined;
  const canRouteThroughDocument =
    document !== undefined &&
    (document.data.mode === "frozen" || document.bindings.datasetId === ds.id);
  // P3.3: this is THE export the focused Stage canvas produces — Copy figure,
  // Copy figure (vector), Export figure… — so it is the one entry point that
  // opts into the auto dash/marker cycle. It asks `windowCyclesSeriesStyles`,
  // literally the call `Stage/useStageSeriesCycle` makes for that same canvas,
  // so screen and PDF cycle together or not at all.
  // Asked against the LIVE view (`st` satisfies `CycleView`) as well as the
  // rendered one: the document this may route through carries its own copy of
  // the view, and only the live singleton is guaranteed to be what PlotStage is
  // drawing right now. The document refusal matters here too, because the
  // FALLBACK branch below (a live-view spec, which never sees
  // `document.publication`) would otherwise cycle while the canvas — which reads
  // the pin straight off the focused window — refuses.
  // THE view this figure is built from -- the document's on that route, the live
  // store's otherwise -- resolved ONCE and handed to the builder AND the overlays
  // below, so every overlay decision (placement, shown curves, offsets gate,
  // palette slot) is made from the object the spec came from (I2, lib/overlayPlacement).
  // (On the document route `windowsForSave` has folded the live view into it.)
  // Review L7: the live fallback never sees the document's pin / encodings, so the
  // canvas' gradient refusal (`windowRampApplies`) is applied to the live view here.
  const liveView = liveFigureView(st, ds);
  const view = canRouteThroughDocument
    ? figureDocumentToPlotView(document)
    : windowRampApplies(st, document) ? liveView : { ...liveView, seriesRamp: null };
  // `count`: the canvas' plotted channels (`usePlotPayload.fetchChannels`) — past
  // the palette's eight the cycle engages on its own, as on screen. Like every
  // other input of this cycle decision it is asked of the LIVE view (above);
  // the overlays' palette slots are a separate decision, made from `view`.
  const count = effectiveChannels(ds.data, st.yKeys, st.xKey, ds.channelRoles, st.seriesOrder).length;
  const autoSeriesStyles = windowCyclesSeriesStyles(st.autoSeriesStyles, st, document, count);
  // BUG-013 review round: the y-span the FOCUSED canvas actually measured its
  // waterfall stagger from — the one thing about this export that cannot be
  // re-derived from `ds`, because a committed zoom on a server-decimated
  // dataset narrows the canvas' own payload to the visible x-window while `ds`
  // still holds every row (see lib/waterfallOffset.ts's header). Read at
  // command time from the module-scope seam `Stage/useLiveSnapshotPublish`
  // writes, the same shape `lib/plotsnapshot.ts` uses for the display bundle,
  // and keyed by dataset so the documented refocus race below cannot stagger
  // one dataset by another's span. `null` (no XY canvas on screen, or one
  // showing a different dataset) falls back to the full DataStruct.
  const waterfallSpan = readLiveWaterfallSpan(ds.id);
  const waterfallXSpan = readLiveWaterfallSpan(ds.id, "xSpan"); // the X step's twin
  const waterfallLogSpan = readLiveWaterfallSpan(ds.id, "logSpan"); // and the decade step's (log curves)
  // The Preferences default trace the focused canvas draws in (Scatter / Line +
  // markers / Step), read like `autoSeriesStyles` from the live store.
  const defaultTrace = st.defaultTrace;
  const defaultLineWidth = st.defaultLineWidth; // and its line width (`exportLineWidth`)
  const built = canRouteThroughDocument
    ? buildFigureSpecFromDocument(document, ds, stem, {
        fmt: o.fmt,
        style: o.style,
        dpi: o.dpi,
        title: o.title,
        xLabel: o.xLabel,
        yLabel: o.yLabel,
        filename: null,
        autoSeriesStyles,
        waterfallSpan,
        waterfallXSpan,
        waterfallLogSpan,
        greyscale: o.greyscale,
        greyExcluded: o.greyExcluded,
        defaultTrace,
        defaultLineWidth,
        // The canvas draws the store's live overlays, appended below; the
        // document's saved copy of them (lib/figureOverlays) would draw twice.
        analysisOverlays: false,
      }, view)
    : buildFigureSpec(s, ds, stem, { ...o, defaultTrace, defaultLineWidth }, { autoSeriesStyles, waterfallSpan, waterfallXSpan, waterfallLogSpan }, view);
  // The increments THIS window's canvas drew ride as hints (lib/liveTickStepsSpec.ts) -- on the
  // document route of a live, unsaved document only (windowTickHints): the fallback may race a refocus.
  // `noTickHints`: a report snapshot renders later, at its own size (review N1).
  const live = canRouteThroughDocument && !extra.noTickHints;
  const spec = withLiveTickHints(built, live ? windowTickHints(st.editableFigures, focused?.id, document) : null);
  // The fit / baseline / peak overlays the canvas splices on after its plotted
  // channels (lib/figureSpecOverlays.ts), decided from `view`. Not on a frozen document: it renders
  // its own snapshot, not the rows the overlay was computed on.
  // An overlay the canvas draws but this figure cannot carry is still left out
  // (never drawn at a guessed X, I1) -- and reported to `extra.onDroppedOverlays`,
  // so the command can say so (lib/overlayDropNotice) instead of dropping it silently.
  const peaks = exportPrefs().peakMarkers ? exportPeakOverlay(ds, st) : null; // an option, off by default
  const sources = { fitOverlay: st.fitOverlay, baselineOverlay: st.baselineOverlay, peakOverlay: peaks, defaultTrace, defaultLineWidth };
  const placed = document?.data.mode === "frozen"
    ? { spec, dropped: drawnOverlayLabels(ds, view, sources) }
    : placeAnalysisOverlays(spec, ds, view, sources, { screen: st.excludedDisplay === "grey", wire: Boolean(o.greyExcluded) });
  extra.onDroppedOverlays?.(placed.dropped);
  // An x-break row or a facet grid draws each layer on its own panel, and says which ones it leaves out (lib/layerPanels).
  const paneled = withPanelLayers(withLiveLegendCorner(placed.spec), view.layers, st.datasets); // an "auto" legend where the screen put it
  if (paneled.note) extra.onLeftOut?.(paneled.note);
  const overlaid = focused?.pageId ? withImportedTitle(paneled.spec, focused.pageId, st.originFigures) : paneled.spec;
  return extra.transparent === undefined ? overlaid : { ...overlaid, transparent: extra.transparent };
}
