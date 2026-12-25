// The Origin-figure APPLY BODY (bundle headroom slice 18,
// `plans/BUNDLE_HEADROOM.md`): everything `applyOriginFigure` does once its
// three preflights have passed, moved verbatim out of store/viewAppliers.ts.
//
// It is loaded in the same `Promise.all` as the apply-only figure libraries
// (`store/originApplyLibs.ts`), so it reaches the store only through the
// namespace `originApplyLibs()` returns. Until that load lands the action
// takes the existing `deferOriginApplyLibs` preflight, exactly as it did
// before; afterwards this body runs synchronously, one undo step and one
// macro step per apply. A load that fails here fails that same preflight,
// which reports it and mutates nothing.
//
// NOTE: nothing reachable from the entry chunk may import this module
// statically, or the bundler folds it back into the eager graph
// (`src/architecture.test.ts`'s SEAMS list is the guard).

import { categoryLookSelection } from "../lib/originBarCategory";
import { withBarSeriesLooks } from "../lib/originBarLook";
import { originHiddenChannels } from "../lib/errorbars";
import { lit } from "../lib/macro";
import { FIGURE_NOTE_PREFIX, FIGURE_SHADE_PREFIX, keepOwnObjects, originDataMarkPatch, originDataMarkShapes } from "../lib/originDataMarks";
import { originRefLines, refLinePatch, refLinesLeftOut } from "../lib/originRefLines";
import { barsBeneath } from "../lib/originPanelPairs";
import { recordPageShown, windowShowsPage } from "../lib/originSamePage";
import { figureLabel, figureLayerFamily, type OriginFigureEntry } from "../lib/originFigures";
import {
  buildOverlayDataset,
  originOverlayDataset,
  overlayCurveLabels,
  overlayCurveStyles,
  overlayDoubleYPair,
  overlayErrorState,
  overlayBooks,
  overlayTopXPair,
  topHasOwnY,
  overlayY2Columns,
  topXAxis,
  topXMap,
  topAxisPatch,
} from "../lib/originOverlayFigure";
import { figureOnHostY, hostedLayerGroup } from "../lib/originHostedLayers";
import { mixedX } from "../lib/originDoubleY";
import { sharedAxesPage } from "../lib/originSharedAxes";
import { extraYOf, multiYLayerGroup, overlayHostedCount, overlayYnColumns } from "../lib/originMultiYLayers";
import { overlayLegendChannels, withoutUnnamedRight } from "../lib/originOverlayLegendChannels";
import { withResolvedAxisTitles } from "../lib/originAxisTitles";
import { axisTitleLabel, hiddenTitleStyles, rightTitleLabel } from "../lib/originHiddenTitles";
import { figureCurveErrorBindings, figureDocumentErrors } from "../lib/originCurveErrorRoles";
import type { ErrorBinding } from "../lib/errorRoles";
import { recordedXConflicts, recordedXOmissions } from "../lib/originRecordedX";
import { originFigureWithSourceMappings } from "../lib/originSources";
import { originDirection } from "../lib/originAxisDirection";
import { paretoTextPatch } from "../lib/originStatText";
import { withOriginScales } from "../lib/originScaleType";
import { figureDivides, originDividePatch } from "../lib/originTickDivide";
import { dedupeWindowTitle, displayedWindowTitle } from "../lib/plotview";
import type { AxisLabelStyles, Dataset, OriginFigure } from "../lib/types";
import { nextDatasetId } from "./idSeq";
import type { OriginApplyLibs } from "./originApplyLibs";
import { applyMapPage } from "./originApplyMapPage";
import { applyFamily, applySpatialPanels, layerOverlays } from "./originApplyPanels";
import { stageCategoryDataset } from "./originApplyCategories";
import { stageStatTextDataset } from "./originApplyStatText";
import { figureWindow, pairWindow } from "./originApplyWindow";
import { ORIGIN_FIGURE_AXIS, ORIGIN_FIGURE_MODE_RESET, ORIGIN_FIGURE_Y2_RESET } from "./originApplyState";
import { toast } from "./toasts";
import type { AppState } from "./useApp";
import { bookErrorLayer } from "./windowDefaults";
import { withWindowDocumentErrors } from "./windowDocuments";

/** The three title fields an apply writes: the labels (the hidden mark kept) and the "Show title" switch beside them. */
const titleLabels = (styles: AxisLabelStyles, l: { x: string; y: string; y2?: string }) => {
  const next = hiddenTitleStyles(styles, l);
  return { xAxisLabel: l.x, yAxisLabel: l.y, ...(JSON.stringify(next) === JSON.stringify(styles) ? {} : { axisLabelStyles: next }) }; // a figure with no hidden title writes no style
};

export { originFigureWithSourceMappings } from "../lib/originSources";
export { runOriginFigureApplyTitled } from "./originApplyTitle"; // names the window an applied page lands on
export { reportOriginNotOpened } from "./originApplyNotOpened"; // says why a page that cannot open did not

/** Import-scoped source datasets the complete graph family may read. Kept in
 * the apply chunk because discovery is only needed after an apply gesture. */
export function originFigureSourceDatasetIds(
  entry: OriginFigureEntry,
  figures: OriginFigureEntry[],
  datasets: Dataset[],
): string[] {
  const siblingSet = new Set(entry.siblingIds);
  const family = figureLayerFamily(entry, figures);
  const ids = new Set<string>();
  const books = new Set<string>();
  for (const member of family.length ? family : [entry]) {
    if (member.datasetId && siblingSet.has(member.datasetId)) ids.add(member.datasetId);
    for (const mappedId of Object.values(member.sourceOverrides ?? {})) {
      if (siblingSet.has(mappedId)) ids.add(mappedId);
    }
    for (const curve of member.figure.curves ?? []) books.add(curve.book);
  }
  for (const ds of datasets) {
    if (!siblingSet.has(ds.id)) continue;
    const book = String((ds.data.metadata ?? {}).origin_book ?? "");
    if (books.has(book)) ids.add(ds.id);
  }
  return [...ids];
}

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** The focused plot window's document errors and the dataset they index,
 *  taken BEFORE the apply: `setActive` re-seeds a window's errors from its
 *  dataset's roles, which would drop the user's own window-only bindings. */
interface PriorErrors { datasetId: string | null; errors: readonly ErrorBinding[] }
function priorErrors(get: SliceGet): PriorErrors | null {
  const s = get();
  const win = s.plotWindows.find((w) => w.id === s.focusedWindowId);
  return win?.kind === "plot" && win.document ? { datasetId: win.datasetId, errors: win.document.bindings.errors } : null;
}

/** Origin's asymmetric / X error bars (`own`, lib/originCurveErrorRoles) into
 *  the focused window's document errors, which the canvas and the export both
 *  draw from; the symmetric ones already ride `errKeys`. `prior` carries the
 *  user's own bindings across the apply's re-seed, while the window stays on
 *  the same dataset (channel indices mean nothing on another). */
function applyFigureErrors(set: SliceSet, get: SliceGet, own: ErrorBinding[], ds: Dataset | undefined, prior: PriorErrors | null): void {
  const s = get();
  const win = s.plotWindows.find((w) => w.id === s.focusedWindowId);
  const now = win?.kind === "plot" ? win.document?.bindings.errors : undefined;
  const current = prior && win?.datasetId === prior.datasetId ? prior.errors : now;
  const errors = figureDocumentErrors(own, ds?.errorRoles, current, s.errKeys);
  if (errors) set(withWindowDocumentErrors(s.plotWindows, s.focusedWindowId ?? "", errors));
}

/** Apply `entry` (figure `id`) to the store. Callers have already run every
 *  preflight and hold the loaded `libs`; `label` is the undo label the
 *  caller's one-edit-step wrapper uses. */
export function runOriginFigureApply(
  set: SliceSet,
  get: SliceGet,
  label: string,
  entry: OriginFigureEntry & { datasetId: string },
  id: string,
  opts: { newWindow?: boolean } | undefined,
  libs: OriginApplyLibs,
): void {
  if (!entry.figure.pie) libs.dropFigurePie(); // a page that is no pie takes the Pie window of the page before it away (every path below)
  // Past every preflight: the apply happens now, as ONE undo step (the
  // wrapper below folds a new window's and a new overlay's own entries in).
  // A heat-map page is one window, the map (originApplyMapPage.ts): none of the XY stage below applies to it, and
  // its undo step is the map window's own, so it records none before that.
  if (applyMapPage(set, get, entry, libs, label)) return;
  get().recordHistory(label);
  // Item 9: open a NEW window for this figure instead of overwriting the
  // focused one. Creating (bound to the figure's dataset) then focusing
  // BEFORE any of the apply logic below runs means every `setActive`/
  // singleton `set()` call further down — already scoped to "the focused
  // window" by construction — lands on this new window. Title comes from
  // the figure's own label (deduped against what's already showing), per
  // item 9's "window title from figureLabel / doc name". (A Library OPEN
  // asks for this itself when the focused window carries edits for other
  // data — figures audit B1, `components/Library/libraryOpen.ts`.)
  if (opts?.newWindow) {
    const s = get();
    const title = dedupeWindowTitle(
      figureLabel(entry),
      s.plotWindows.map((w) => displayedWindowTitle(w, s.datasets)),
    );
    const winId = s.createWindow(entry.datasetId, undefined, title);
    s.focusWindow(winId);
  }
  const prior = priorErrors(get);
  const siblings = get().datasets.filter((d) => entry.siblingIds.includes(d.id));
  // Source mappings first, then Origin's `%(?X)`-style axis-title codes
  // resolved from each layer's own curve columns (A6).
  const prepare = (member: OriginFigureEntry) =>
    withResolvedAxisTitles(originFigureWithSourceMappings(member, siblings), siblings);
  // layers on one frame with the same X and Y range are one plot (F-1661): read as one layer from here on
  const shared = sharedAxesPage(entry, get().originFigures, prepare);
  entry = shared.entry;
  const resolvedEntry = prepare(entry);
  const fig = resolvedEntry.figure;
  // Cross-book figures (curves spanning ≥2 workbooks) materialize as an
  // overlay dataset (owner decision) so the combined graph Origin showed is
  // reproduced in one plot; re-applying reuses the existing overlay.
  const overlayName = `${entry.stem}:${figureLabel(entry)} (overlay)`;
  // Scope overlay resolution to THIS import's datasets: Origin's default book
  // names (Book1/Book2/…) repeat across separate projects, so resolving
  // against every dataset in the store would silently combine the wrong
  // books. Reuse is keyed on the import-scoped graph-window family id (not
  // the clicked layer id or display name), so every layer and entry point
  // rebuilds the same overlay without colliding across imports.
  const layerFamily = applyFamily(entry, shared.all, prepare, siblings, get().datasets, libs);
  const familyIds = new Set(layerFamily.map((member) => member.id));
  const noteLines = (drawn: OriginFigure[]) => { const note = refLinesLeftOut(fig.name, layerFamily.map((m) => prepare(m).figure), drawn); if (note) toast(note, "info"); };
  // Read BEFORE anything below changes the stage: the user's own objects stay only over the page the window already shows
  // (lib/originSamePage); over any other page or plot the apply starts from the page's own, as it always did for notes.
  const samePage = windowShowsPage(get(), familyIds);
  const own = <T extends { id: string }>(cur: readonly T[], prefix: string, fresh: T[]): T[] => (samePage ? keepOwnObjects(cur, prefix, fresh) : fresh);
  const marks = (f: OriginFigure) => samePage
    ? originDataMarkPatch(get().shapes, f, entry.id)
    : { // the user's lines and reference lines belong to the old view; a key is written only when there is something to clear
        ...(get().shapes.length ? { shapes: originDataMarkShapes([], f, entry.id) } : originDataMarkPatch([], f, entry.id)),
        ...(get().refLines.length ? { refLines: [] } : {}),
      };
  const overlaySource = layerFamily[0]?.id ?? entry.id;
  const existing = get().datasets.find((d) =>
    familyIds.has(String((d.data.metadata ?? {}).origin_overlay_source ?? "")));
  // A8: a double-Y window whose layers do not share one dataset builds ONE
  // overlay -- the lower layer's curves on y, the upper layer's on y2 --
  // instead of dropping the right-axis layer (Absorption-D3 Cys_Cu).
  const members = layerFamily.map(prepare);
  const sameBook = libs.doubleYPartner(resolvedEntry, members);
  const y2Pair = overlayDoubleYPair(members) ?? (sameBook && mixedX(members) ? ([members[0], members[1]] as const) : null); // each curve on its own X
  // B2, the mirror: the upper layer shares the frame and the Y axis but has
  // its own X, drawn on top (SerialCore Bqqbar Graph2). Its curves join the
  // overlay mapped onto the lower layer's X, and the top axis labels them.
  const topPair = y2Pair ? null : overlayTopXPair(members);
  // F-1173: three or more coincident layers, every one above the first with no Y axis of its own: all drawn on the first's Y
  const hostedGroup = y2Pair || topPair ? null : hostedLayerGroup(members);
  // F-1174: three or more coincident layers each with its own Y numbers: layer 2 on Y2, layer 3 on Y3, ...
  const multiYAll = y2Pair || topPair || hostedGroup ? null : multiYLayerGroup(members);
  const multiY = multiYAll && [multiYAll.host, multiYAll.right, ...multiYAll.extras].every((m) => overlayBooks(m.figure, siblings).length > 0) ? multiYAll : null; // a layer whose books did not import: the old apply
  const main = hostedGroup?.host.figure ?? multiY?.host.figure ?? (y2Pair ?? topPair)?.[0].figure ?? fig;
  const right = y2Pair?.[1].figure ?? multiY?.right.figure ?? (topPair && topHasOwnY(topPair[0].figure, topPair[1].figure) ? topPair[1].figure : undefined);
  const yExtra = multiY?.extras.map((m) => m.figure);
  const top = topPair?.[1].figure;
  // B1: a >=2-layer window whose layers each plot several books keeps every
  // layer as its own panel, each on its own overlay, when the page geometry
  // is trusted; otherwise the clicked layer's overlay below, as before.
  if (layerFamily.length >= 2 && !y2Pair && !topPair && !hostedGroup && !multiY) {
    const staged = layerOverlays(members, siblings, get().datasets);
    if (staged && applySpatialPanels(set, get, entry, id, fig.name, staged.family, libs, staged.datasets)) return;
  }
  // A2 (owner decision 2026-11-20): a curve's RECORDED X wins over the
  // per-series nearest-preceding-X view; when they differ, the overlay draws
  // each curve against its own recorded X column. Only for a one-layer window
  // (or the A8 pair, whose overlay carries both layers): the same-dataset
  // double-Y and spatial multi-panel paths below would otherwise be skipped
  // and every other layer dropped.
  const bookDs = get().datasets.find((d) => d.id === entry.datasetId);
  const bookSel = bookDs ? libs.figureChannelSelection(fig, bookDs) : null;
  // A figure a Stat fold tagged with a `plotType` (Pareto, box, ...) opens its own Stat view, which reads the
  // text X itself: the recorded-X overlay and its omissions do not apply to it (pass 26 B1).
  const statFold = (!!bookDs && !!libs.figureStatState(fig, bookDs).statMode) || !!fig.bar_categories; // a category chart reads its own joined dataset
  const ownX = (layerFamily.length < 2 || !!y2Pair || !!topPair)
    && !!bookDs && !statFold && recordedXConflicts(fig, bookDs, bookSel);
  const leftOut = statFold ? [] : recordedXOmissions(fig, bookDs ? [bookDs, ...siblings] : siblings); // every book of the layer
  if (leftOut.length) toast(`${fig.name}: left out — ${leftOut.join("; ")}`, "info");
  // F-480: Origin's plot range rides the overlay as blanked rows; a window the sheet cannot hold builds none (refused below)
  const bookWin = y2Pair || topPair || multiY ? pairWindow([main, right, top, ...(yExtra ?? [])].filter((f): f is OriginFigure => !!f), bookDs) : figureWindow(fig, bookDs, false);
  if (bookWin.refusal && (y2Pair || topPair || multiY)) toast(bookWin.refusal, "info");
  const overlay = bookWin.refusal || fig.bar_categories ? null : buildOverlayDataset(main, siblings, right ?? top, ownX || (!!y2Pair && !!fig.second_y_pair && !!bookWin.rowRange) /* a split layer's window: from either half */, top && topXMap(main, top), bookWin.rowRange, !statFold, hostedGroup?.hosted.map((m) => m.figure), yExtra);
  if (overlay) {
    const maskedHidden = overlay.metadata?.origin_masked_hidden as Record<string, number> | undefined;
    if (maskedHidden) toast(`${fig.name}: ${Object.entries(maskedHidden).map(([c, n]) => `${n} masked cell${n === 1 ? "" : "s"} of ${c}`).join(", ")} not drawn, as in Origin (the worksheet keeps the values)`, "info");
    const targetId = existing?.id ?? nextDatasetId();
    const refreshed = originOverlayDataset(targetId, overlayName, overlay, overlaySource, entry.id, existing);
    if (existing) {
      set((s) => ({
        datasets: s.datasets.map((d) =>
          d.id === existing.id ? refreshed : d
        ),
      }));
    } else {
      get().addDataset(refreshed, undefined, true); // the target window is already chosen above
      toast(`built overlay — ${overlay.labels.length} curves`, "ok");
    }
    if (targetId) {
      get().setActive(targetId);
      const src = refreshed.data;
      const n = src?.labels.length ?? 0;
      const y2 = overlayY2Columns(src);
      const layers = right && y2.length ? [main, right] : hostedGroup ? [main, ...hostedGroup.hosted.map((m) => figureOnHostY(main, m.figure))] : [main];
      const axisTags: (0 | 1)[] = hostedGroup ? layers.map(() => 0) : [0, 1];
      const yn = overlayYnColumns(src); // F-1174: Y3+ columns
      const errs = overlayErrorState(src); // Origin error-bar columns: whiskers only
      set({
        // F4.4 review L1: every branch below that installs a plot onto an
        // ALREADY-active dataset must clear the durable `facetKey`
        // binding explicitly -- `setActive` only resets it on a GENUINE
        // dataset switch (`datasetViewDefaults`), so re-applying a figure
        // onto the dataset that's already showing would otherwise leave a
        // prior `facetByColumn`'s binding in place, and a later focus
        // round-trip would resurrect that REPLACED facet grid instead of
        // this plain/spatial one (`useEffectiveComposition`'s fallback).
        // `composition` itself needs no matching explicit clear here --
        // `setActive`'s `focusTransientReset()` already nulls it
        // UNCONDITIONALLY, genuine switch or not.
        ...ORIGIN_FIGURE_MODE_RESET,
        ...ORIGIN_FIGURE_Y2_RESET,
        ...(yn.length && yExtra ? { yAxes: yExtra.map(extraYOf), yAxisOf: Object.fromEntries(yn.flatMap(([n, cols]) => cols.map((c) => [c, +n]))) } : {}),
        ...ORIGIN_FIGURE_AXIS,
        // B2: the top layer's own X; each axis' Origin "Divide by" (lib/originTickDivide).
        // axis direction: ascending limits + the reversed flags (lib/originAxisDirection)
        ...withOriginScales(main, right && y2.length ? right : null, originDirection(main, right && y2.length ? right : null, originDividePatch(get(), figureDivides(main, right), topAxisPatch(get().xFmt, top && topXAxis(main, top)).xFmt))),
        ...(right && y2.length ? {
          y2Keys: y2.filter((i) => !errs.errorColumns.includes(i)), // whiskers ride their curve, never a series
          y2AxisLabel: rightTitleLabel(right),
        } : {}),
        xKey: null,
        yKeys: barsBeneath(Array.from({ length: n }, (_, i) => i).filter((i) => !errs.errorColumns.includes(i)), y2, right),
        hiddenChannels: errs.errorColumns,
        errKeys: libs.withCurveErrKeys(bookErrorLayer(refreshed).errKeys, errs.errKeys),
        // Restore each overlay column's decoded line/scatter look + legend caption.
        seriesStyles: overlayCurveStyles(src),
        seriesLabels: overlayCurveLabels(src),
        // Origin's real axis titles ("" falls back to the data-derived label).
        ...titleLabels(get().axisLabelStyles, { x: axisTitleLabel("x", main, ...(right ? [right] : [])), y: axisTitleLabel("y", main), ...(right && y2.length ? { y2: rightTitleLabel(right) } : {}) }), // a title Origin hides stays blank (F-330)
        // Pin the figure's decoded floating text; replace the page's own so re-applying
        // or switching figures never stacks stale marks (a y2 layer's on y2).
        annotations: own(get().annotations, FIGURE_NOTE_PREFIX, libs.originFigureAnnotations(layers, entry.id, axisTags)),
        // Decoded Rect* region bands (item 41) — REPLACE, same lifecycle
        // as annotations (figures without shades clear the plot's bands).
        regionShades: own(get().regionShades, FIGURE_SHADE_PREFIX, libs.originRegionShades(layers, entry.id, axisTags)),
        ...marks(main), // the lower layer's own lines (its axes are the plot's)
        ...refLinePatch(get().refLines, originRefLines(layers, entry.id, axisTags), samePage), // Origin's reference lines (F-1560); after `marks`, which clears the old view's
        // Origin's legend placement -> nearest corner preset + decoded title
        // header (decode #52; position only when decoded, never guessed).
        // an overlay holds one column per curve, in curve order: legend plot p is column p (else the boxes stay merged)
        ...withoutUnnamedRight(libs.originLegendState(main, overlayLegendChannels(n, y2.length + yn.flatMap(([, cols]) => cols).length + overlayHostedCount(src), main.curves?.length)), right && y2.length ? y2 : [], !!right?.legend_labels?.length),
      });
      noteLines(layers);
      applyFigureErrors(set, get, errs.roles, refreshed, prior);
      recordPageShown(get().focusedWindowId, overlaySource, get().activeId);
      get().recordMacro(`Apply figure ${lit(fig.name)}`, `qz.applyFigure(${lit(id)})`);
      return;
    }
  }
  // Origin's double-Y idiom: a 2-layer graph window whose layers both
  // resolved to this SAME dataset. Applying either layer's entry then
  // offers the combined view Origin showed — layer-1 curves on the
  // primary Y axis, layer-2 curves on the secondary (y2) axis — instead
  // of just the clicked layer's own curves. Axis range/log come from the
  // LOWER layer number (Origin draws layer 1's axis as the "main" one).
  const partner = sameBook;
  const dsForPartner = partner ? get().datasets.find((d) => d.id === entry.datasetId) : null;
  if (partner && dsForPartner) {
    const resolvedPartner = prepare(partner);
    const lower = (resolvedEntry.figure.layer ?? 1) <= (resolvedPartner.figure.layer ?? 1)
      ? resolvedEntry : resolvedPartner;
    const upper = lower === resolvedEntry ? resolvedPartner : resolvedEntry;
    const baseSel = libs.figureChannelSelection(lower.figure, dsForPartner);
    const partnerSel = libs.figureChannelSelection(upper.figure, dsForPartner);
    if (baseSel && partnerSel) {
      const plotted = [
        ...baseSel.yKeys,
        ...partnerSel.yKeys.filter((k) => !baseSel.yKeys.includes(k)),
      ];
      get().setActive(entry.datasetId);
      set({
        ...ORIGIN_FIGURE_MODE_RESET,
        ...ORIGIN_FIGURE_AXIS,
        ...(fig.second_y_pair ? { rowRange: bookWin.rowRange } : {}), // F-480: a split layer keeps its plot range
        ...withOriginScales(lower.figure, upper.figure, originDirection(lower.figure, upper.figure, originDividePatch(get(), figureDivides(lower.figure, upper.figure), topAxisPatch(get().xFmt).xFmt))),
        xKey: baseSel.xKey,
        // The plotted-channel list derives from yKeys ALONE (y2Keys only tags
        // which of them sit on the right axis), so yKeys must be the UNION of
        // both layers' channels (lower layer first) or layer-2's curves never
        // render. The filter also dedupes a y2 channel that overlaps primary.
        yKeys: barsBeneath(plotted, partnerSel.yKeys, upper.figure),
        // A legend hide belongs to the view being replaced. Preserve only
        // structural Origin error/X-column hiding, except when the saved
        // graph explicitly plots that column as a curve.
        hiddenChannels: originHiddenChannels(dsForPartner.data).filter((key) => !plotted.includes(key)),
        // Origin's own error-bar plots (OriginCurve.yErr) over the book's pairings.
        errKeys: libs.withCurveErrKeys(
          libs.withCurveErrKeys(bookErrorLayer(dsForPartner).errKeys, libs.figureCurveErrKeys(lower.figure, dsForPartner)),
          libs.figureCurveErrKeys(upper.figure, dsForPartner),
        ),
        y2Keys: partnerSel.yKeys,
        ...(fig.second_y_pair && bookWin.refusal ? { yKeys: [], y2Keys: [] } : {}), // a range the sheet cannot hold: empty, told above
        // Layer 2's own axis state -> the secondary axis (13.2 #6): range,
        // scale (withOriginScales), and title (falls back to auto when undecoded).
        y2AxisLabel: rightTitleLabel(upper.figure, false),
        seriesStyles: { ...baseSel.styles, ...partnerSel.styles },
        seriesLabels: { ...baseSel.labels, ...partnerSel.labels },
        ...titleLabels(get().axisLabelStyles, { x: axisTitleLabel("x", lower.figure, upper.figure), y: axisTitleLabel("y", lower.figure), y2: rightTitleLabel(upper.figure, false) }), // a title Origin hides stays blank (F-330)
        // Both layers' marks (lower first) — REPLACE, never stack. The upper
        // layer's marks are tagged axis:1 so they land on y2 (fix #3), not
        // the primary axis lower.figure's own marks stay on.
        annotations: own(get().annotations, FIGURE_NOTE_PREFIX, libs.originFigureAnnotations([lower.figure, upper.figure], entry.id, [0, 1])),
        // Both layers' region bands, the upper layer's tagged to y2 (item 41).
        regionShades: own(get().regionShades, FIGURE_SHADE_PREFIX, libs.originRegionShades([lower.figure, upper.figure], entry.id, [0, 1])),
        ...marks(lower.figure), // the lower layer's own lines
        ...refLinePatch(get().refLines, originRefLines([lower.figure, upper.figure], entry.id, [0, 1]), samePage),
        ...libs.originLegendState(lower.figure),
      });
      noteLines([lower.figure, upper.figure]);
      const meta = dsForPartner.data.metadata ?? {};
      applyFigureErrors(set, get, [lower.figure, upper.figure].flatMap((f) => figureCurveErrorBindings(f, meta)), dsForPartner, prior);
      recordPageShown(get().focusedWindowId, overlaySource, get().activeId);
      get().recordMacro(`Apply figure ${lit(fig.name)}`, `qz.applyFigure(${lit(id)})`);
      return;
    }
    // Either layer's curves didn't map to a channel — fall back below.
  }
  // Multi-panel spatial apply (decode-plan #36): ≥2 same-window layers
  // that didn't (or couldn't) combine as a Y/Y2 pair — the "Fixed Lambdas
  // SI"!Graph6-style 2-stack, or any ≥2-layer composite/panel window.
  // Arrange each layer as its OWN panel, placed per the page's real
  // spatial layout (`originFigures.resolveSpatialPanels`, which resolves
  // every layer, ALSO collapses a frame-coincident double-Y pair into one
  // merged panel before handing the rest to
  // `originPanels.computePanelLayout` — the PNR/S7/Book33 fix: a y2
  // overlay's frame used to trip the whole figure into a bogus 1xN
  // ordinal stack — falling back to a plain top-to-bottom stack only when
  // the (post-merge) geometry wasn't decoded), when EVERY layer resolves
  // to a dataset + plotted channels (all-or-nothing). Falls through to the
  // clicked layer's own single-layer apply below, with a status note, when
  // any layer doesn't resolve.
  const family = members;
  // F-480: a layer with a plot range draws only through its own overlay (`layerOverlays`); plain panels have no window
  if (family.length >= 2 && family.some((member) => member.figure.row_range)) {
    toast(`${fig.name}: a layer's plot range cannot be drawn on the panels here — showing this layer only`, "info");
  } else if (family.length >= 2) {
    if (applySpatialPanels(set, get, entry, id, fig.name, family, libs)) return;
    toast(
      "multi-panel layout: not every layer resolved a dataset — showing this layer only",
      "info",
    );
  }
  // A box / violin page plotting a TEXT column of its book (soil deep Graph1) reads a derived dataset that
  // carries that column as its category positions, as Origin plots it; any other page reads the book.
  const statTextId = stageStatTextDataset(set, get, get().datasets.find((d) => d.id === entry.datasetId), fig, overlayName, familyIds, overlaySource, entry.id);
  const category = statTextId ? null : stageCategoryDataset(set, get, fig, overlayName, familyIds, overlaySource, entry.id);
  const stageId = statTextId ?? category?.id ?? entry.datasetId;
  get().setActive(stageId);
  // Decoded curve bindings (partial recall, 100% precision) select the
  // actually-plotted channels; without them the default view stands.
  const ds = get().datasets.find((d) => d.id === stageId);
  // A pie / doughnut opens the Pie window on its columns; the XY stage draws none of it.
  const pie = libs.queueFigurePie(fig, ds);
  const selection = ds && !pie ? libs.figureChannelSelection(fig, ds) : null;
  const statState = withBarSeriesLooks(libs.figureStatState(fig, ds), selection ?? (category ? categoryLookSelection(fig, category.ys) : null), ds); // wave 50: a bar page's series keep the author's fills, patterns and borders
  // A3: curves recorded but none resolved -> an empty plot, never every channel
  // (a Stat Stage figure reads its own column, so it is not that case).
  const failClosed = !pie && !selection && !statState.statMode && libs.figureHasCurveEvidence(fig);
  const win = figureWindow(fig, ds, ownX);
  if (win.refusal) toast(win.refusal, "info");
  // a category chart whose books no longer join: drawn empty with the reason, never as the lines of its columns
  const categoryFailed = !!fig.bar_categories && !category;
  if (categoryFailed) toast(`${fig.name}: its text categories no longer join (a column, its text X or an error column is missing) — drawn empty, not guessed`, "info");
  noteLines([fig]);
  set({
    ...ORIGIN_FIGURE_MODE_RESET,
    ...ORIGIN_FIGURE_Y2_RESET,
    ...ORIGIN_FIGURE_AXIS,
    ...withOriginScales(fig, null, originDirection(fig, null, originDividePatch(get(), figureDivides(fig), topAxisPatch(get().xFmt).xFmt))),
    ...titleLabels(get().axisLabelStyles, { x: axisTitleLabel("x", fig), y: axisTitleLabel("y", fig) }), // a title Origin hides stays blank (F-330)
    // Pin the figure's decoded floating text; REPLACE, never stack.
    annotations: own(get().annotations, FIGURE_NOTE_PREFIX, libs.originFigureAnnotations([fig], entry.id)),
    regionShades: own(get().regionShades, FIGURE_SHADE_PREFIX, libs.originRegionShades([fig], entry.id)),
    ...marks(fig), // floating columns / vectors
    ...refLinePatch(get().refLines, originRefLines([fig], entry.id), samePage), // the page's own lines; no key when there is none
    ...libs.originLegendState(fig, selection?.curveChannels),
    ...libs.figureSelectionState(selection, failClosed || pie ? fig : undefined),
    ...(win.refusal || categoryFailed ? { yKeys: [] } : category ? { yKeys: category.ys } : {}), // every curve of a category chart, by name
    rowRange: win.rowRange, // Origin's plot range, or none (F-480)
    // An all-histogram figure opens on the Stat Stage's histogram.
    ...statState,
    ...libs.figurePolarState(fig),
    ...libs.figurePieState(fig),
    // A heatmap / contour opens the Map tab on its matrix / XYZ columns.
    ...libs.figureMapState(fig, ds),
    hiddenChannels: ds
      ? originHiddenChannels(ds.data).filter((key) => selection ? !selection.yKeys.includes(key) : true)
      : [],
    // Origin's own error-bar plots (OriginCurve.yErr) over the book's pairings.
    ...(ds ? { errKeys: libs.withCurveErrKeys(bookErrorLayer(ds).errKeys, libs.figureCurveErrKeys(fig, ds)) } : {}),
  });
  const sized = statState.statPicks?.mode === "pareto" ? paretoTextPatch(fig, get()) : null; // a Pareto page's own text sizes where they differ from the Stage's (F-995)
  if (sized) set(sized);
  // A ridgeline's X is its stacking axis, reversed by Origin's own template (B on top): no notice for that one.
  if (statState.statMode && (fig.y_from > fig.y_to || (statState.statPicks?.mode !== "ridgeline" && fig.x_from > fig.x_to))) {
    // the Stat Stage draws its own axes: say so rather than present a forward plot as Origin's reversed one
    toast(`${fig.name}: an axis runs reversed in Origin; the Stat Stage draws it forward`, "info");
  }
  if (statState.statMode && fig.ref_lines?.some((ln) => !ln.edge)) toast(`${fig.name}: its reference lines are not drawn on the Stat Stage`, "info");
  applyFigureErrors(set, get, ds ? figureCurveErrorBindings(fig, ds.data.metadata ?? {}) : [], ds, prior);
  // A ternary figure opens the ternary workshop on Origin's A, B, C columns.
  libs.queueFigureTernary(fig, ds);
  if (pie) toast(`${fig.name}: a ${fig.pie?.hole ? "doughnut" : "pie"} chart — drawn in the Pie chart window`, "info");
  if (failClosed) {
    // Fail closed (A3): the stage stays empty and says why; never every channel.
    // A layer whose only curve evidence is curves the importer left out says so (not "none resolved").
    const leftOutOnly = (fig.curves?.length ?? 0) === 0;
    toast(leftOutOnly
      ? `${fig.name}: its curves were left out of the import — drawn empty, not guessed (see Recover for each one)`
      : `${fig.name}: none of its curves resolved to a column with data — drawn empty, not guessed`, "info");
  }
  if (Object.values(get().seriesStyles).some((st) => st?.bars === "horizontal")) {
    // The plot turns on its side (lib/uplotOrient): say what that switches off.
    toast(`${fig.name}: horizontal bars — pan, region and analysis tools and dragging lines, labels or shapes are off on this turned plot`, "info");
  }
  recordPageShown(get().focusedWindowId, overlaySource, get().activeId);
  get().recordMacro(`Apply figure ${lit(fig.name)}`, `qz.applyFigure(${lit(id)})`);
}

