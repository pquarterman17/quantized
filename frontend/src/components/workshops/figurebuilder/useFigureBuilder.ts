// Figure builder state hook. Holds the publication-figure parameters, builds the
// shared request spec from the active dataset + on-screen plot state, drives a
// debounced server-rendered PNG preview, and exports at the chosen format/DPI.
// The heavy rendering is the matplotlib export route — this is a thin WYSIWYG
// layer on top of it (the export backend already existed; this adds the preview).

import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import { appendErrorBinding, patchErrorBindingList, removeErrorBindingFromList } from "./canonicalErrors";
import { toggleChannelPlotted, toggleChannelSecondary, type ChannelMembership } from "./canonicalChannels";
import { withFacetKey, withoutFacet } from "./canonicalFacet";
import { effectiveFigureOverrides, effectiveXBreaks, migrateXBreaksPatch, publicationOverridesDelta } from "./canonicalOverrides";
import { useExportPeakMarkers } from "./useExportPeakMarkers";
import { computeCanonicalReadiness, type CanonicalReadiness } from "./canonicalReadiness";
import { appendRefLine, patchRefLineList, removeRefLineFromList } from "./canonicalRefLines";
import { regionShadeBindings } from "./canonicalRegionShades";
import { deriveShapeRows, patchShapeList, removeShapeFromList } from "./canonicalShapes";
import { canonicalSeriesOps } from "./canonicalSeriesOps";
import { selectSessionCyclesSeriesStyles, selectSessionExportStale, selectSessionLiveDrifted, sessionTickHints } from "./canonicalSession";
import { exportDpiFor, exportFormatFor, exportPrefs, exportPrefsSlot, seedDocumentOutput } from "../../../lib/exportPrefs";
import { FIGURE_STYLE_DPI } from "./figureOutputConstants";
import { pageSetupBinding, tickFormatBindings, withPresetPage } from "./canonicalPage";
import { buildLegacyFigureDoc, buildLegacyPreviewSpec, type LegacyFigureState } from "./legacyFigure";
import { dragPreviewElement } from "./previewDrag";
import { exportPreviewFigure } from "./previewExport";
import { useFullSavedFitDocument } from "./useFullSavedFitDocument";
import { editPreviewElementText, previewElementText, selectPreviewElement } from "./previewSelect";
import { useGraphTemplates } from "./useGraphTemplates";
import { usePreviewRender } from "./usePreviewRender";
import type { FigureOverrides } from "../../../lib/figureOverrides";
import { secondaryAxisFromView } from "../../../lib/axisspec";
import { figureDocumentToPlotView, type FigureViewState } from "../../../lib/figureDocument";
import type { ExportSeriesStyle } from "../../../lib/exportStyles";
import { inferErrorBindings, type ErrorBinding, type ErrorSide } from "../../../lib/errorRoles";
import { defaultDenseChannels, effectiveChannels } from "../../../lib/plotdata";
import { xAxisIsClock, xAxisIsDate } from "../../../lib/tickFormat";
import type { AxisScale, DataStruct, RefLine, Shape } from "../../../lib/types";
import { figurePublicationDirty } from "../../../store/figureUnsavedEdits";
import { nextFigureDocId } from "../../../store/idSeq";
import { useActiveDataset, useApp } from "../../../store/useApp";
import "../../../store/figureLifecycleReady";

// Output format/style/DPI constants live in figureOutputConstants.ts (pure
// data, extracted to fund F2.4e's shape-drag addition) — re-exported here so
// every existing importer of this module is untouched.
export { FIGURE_FORMATS, FIGURE_STYLES, FIGURE_STYLE_DPI } from "./figureOutputConstants";

export function useFigureBuilder() {
  const active = useActiveDataset();
  const yKeys = useApp((s) => s.yKeys);
  const xKey = useApp((s) => s.xKey);
  const liveY2 = useApp(useShallow(secondaryAxisFromView)); // legacy mode mirrors the live y2 axis
  const { excludedDisplay, defaultTrace, plotTemplate, defaultLineWidth } = useApp(useShallow((s) => ({ excludedDisplay: s.excludedDisplay, defaultTrace: s.defaultTrace, plotTemplate: s.plotTemplate, defaultLineWidth: s.defaultLineWidth })));
  const livePage = useApp(useShallow((s) => ({ pageSetup: s.pageSetup, setPageSetup: s.setPageSetup }))); // audit #5
  const { xScale, yScale, xFmt, yFmt } = useApp(useShallow((s) => ({ xScale: s.xScale, yScale: s.yScale, xFmt: s.xFmt, yFmt: s.yFmt })));
  const seriesStyles = useApp((s) => s.seriesStyles);
  const setStatus = useApp((s) => s.setStatus);
  const figureDocSeed = useApp((s) => s.figureDocSeed);
  const clearFigureDocSeed = useApp((s) => s.clearFigureDocSeed);
  const addFigureDoc = useApp((s) => s.addFigureDoc);
  const datasets = useApp((s) => s.datasets);
  const plotWindows = useApp((s) => s.plotWindows);
  const focusedWindowId = useApp((s) => s.focusedWindowId);
  const publicationSession = useApp((s) => s.figurePublicationSession);
  const patchFigurePublicationDraft = useApp((s) => s.patchFigurePublicationDraft);
  const applyFigurePublicationEdit = useApp((s) => s.applyFigurePublicationEdit);
  const cancelFigurePublicationEdit = useApp((s) => s.cancelFigurePublicationEdit);

  const [out0] = useState(() => { const p = exportPrefs(); return { style: p.stylePreset, dpi: exportDpiFor(p.stylePreset) ?? FIGURE_STYLE_DPI.default }; }); // Preferences ▸ Export
  const [fmt, setFmt] = useState<string>(() => exportFormatFor());
  const [style, setStyleRaw] = useState(out0.style);
  const [dpi, setDpi] = useState(out0.dpi); const [rasterDense, setRasterDense] = useState(false); // dense markers: per export, never saved
  const [title, setTitle] = useState("");
  const [xLabel, setXLabel] = useState("");
  const [yLabel, setYLabel] = useState("");
  // Property-panel overrides (#11): one config object, folded into the spec.
  const [overrides, setOverrides] = useState<FigureOverrides>({});
  // Channel picks: default = mirror the on-screen plot; a re-opened FigureDoc
  // (#12) restores its own picks without touching the live plot state.
  const [docXKey, setDocXKey] = useState<number | null | undefined>(undefined);
  const [docYKeys, setDocYKeys] = useState<number[] | null | undefined>(undefined);
  // Grouped doc (#12 Slice 5): only ever set by opening a FigureDoc whose
  // config carries one (the Graph Builder handoff) -- the plain builder,
  // mirroring the live on-screen plot, has no "group" concept of its own,
  // so a fresh (non-doc-seeded) builder always sends group_col: undefined.
  const [docGroupCol, setDocGroupCol] = useState<number | null>(null);
  const [docScales, setDocScales] = useState<{ x: AxisScale; y: AxisScale } | undefined>(undefined);
  // FigureDoc styles are aligned to its saved Y display order. `undefined`
  // means a fresh builder should continue mirroring live per-channel styles;
  // null is an explicitly style-free saved document.
  const [docSeriesStyles, setDocSeriesStyles] = useState<
    (ExportSeriesStyle | null)[] | null | undefined
  >(undefined);
  // Frozen doc (#12): render from its data snapshot instead of the live dataset.
  const [frozenData, setFrozenData] = useState<DataStruct | null>(null);

  // Restore an opened FigureDoc's full config into the builder (one-shot).
  useEffect(() => {
    if (!figureDocSeed) return;
    const c = figureDocSeed.config;
    setFmt(c.fmt);
    setStyleRaw(c.style);
    setDpi(c.dpi); // doc carries its own saved dpi — restore verbatim, not the preset default
    setTitle(c.title);
    setXLabel(c.xLabel);
    setYLabel(c.yLabel);
    setOverrides(c.overrides ?? {});
    setDocXKey(c.xKey);
    setDocYKeys(c.yKeys);
    setDocGroupCol(c.groupCol ?? null); // absent on a pre-Slice-5 doc -> null
    setDocScales({ x: c.xScale, y: c.yScale });
    setDocSeriesStyles(c.seriesStyles);
    setFrozenData(!figureDocSeed.live ? (figureDocSeed.dataSnapshot ?? null) : null);
    clearFigureDocSeed();
  }, [figureDocSeed, clearFigureDocSeed]);
  // Which panel group a preview click focused (#13).
  const [focusGroup, setFocusGroup] = useState<string | null>(null);
  // Selection is a monotonic signal, not just the group name: re-selecting
  // the SAME element after the user manually collapsed its panel must still
  // reopen it, but a boolean/string `forceOpen` prop that stays unchanged
  // gives Group's effect nothing to react to. Bumping this on every
  // selection gives it one.
  const [focusNonce, setFocusNonce] = useState(0);

  // Style preset change: sync DPI to that preset's calibrated value (audit
  // follow-up — the field previously stayed wherever it was left, so a
  // journal preset's dpi never actually reached the export dialog). The user
  // can still freely override the DPI field afterwards; only a *style*
  // change re-syncs it.
  function setStyle(next: string, keepDpi = false): void { // keepDpi: the user typed one (UX-H)
    setStyleRaw(next);
    const presetDpi = keepDpi ? undefined : exportDpiFor(next); // calibrated preset DPI wins over the pref
    if (presetDpi !== undefined) setDpi(presetDpi);
  }

  const canonical = publicationSession !== null;
  const [touched, setTouched] = useState<string[]>(() => useApp.getState().figurePublicationSession?.chosen ?? []); // output fields the user edited: Preferences ▸ Export stops seeding them
  const prefs = exportPrefsSlot.use();
  const canonicalDocument = useMemo(() => seedDocumentOutput(publicationSession?.draft ?? null, touched), [publicationSession?.draft, touched, prefs]); // eslint-disable-line react-hooks/exhaustive-deps -- seedDocumentOutput reads `prefs`
  const canonicalView = canonicalDocument ? figureDocumentToPlotView(canonicalDocument) : null;
  const canonicalDataset = canonicalDocument?.bindings.datasetId
    ? datasets.find((dataset) => dataset.id === canonicalDocument.bindings.datasetId) ?? null
    : null;
  const fullFit = useFullSavedFitDocument(canonicalDocument, canonicalDataset, useApp((s) => s.staleFits)); // a saved display fit's full curve
  const marks = useExportPeakMarkers(canonicalDocument, canonicalDataset);
  const cyclesStyles = useApp(selectSessionCyclesSeriesStyles); // P3.3 -- see that selector's doc
  const tickHints = sessionTickHints(useApp.getState()); // read at render: publishing re-renders nothing
  // F2.3c: readiness resolution itself lives in canonicalReadiness.ts (a pure
  // function of document + dataset + the app's excluded-rows mode) -- this hook just memoizes the call.
  const canonicalReadiness = useMemo<CanonicalReadiness | null>(
    () => computeCanonicalReadiness(fullFit.doc, canonicalDataset, cyclesStyles, excludedDisplay, defaultTrace, defaultLineWidth, tickHints, marks.live),
    [fullFit.doc, canonicalDataset, cyclesStyles, excludedDisplay, defaultTrace, defaultLineWidth, tickHints?.x, tickHints?.y, tickHints?.y2, marks.on, marks.live], // eslint-disable-line react-hooks/exhaustive-deps -- published values, not the object; xLabels moves only on a pan, which stales the draft
  );
  const canonicalData = canonicalReadiness?.state === "missing-source" ? null : canonicalReadiness?.data ?? null;
  const patchCanonical = (patch: (document: NonNullable<typeof canonicalDocument>) => NonNullable<typeof canonicalDocument>) => {
    if (!canonical) return;
    patchFigurePublicationDraft((draft) => patch(draft));
  };
  const setCanonicalOutput = (patch: Partial<NonNullable<typeof canonicalDocument>["output"]>) =>
    (setTouched((t) => [...t, ...Object.keys(patch)]), patchCanonical((document) => ({ ...document, output: { ...document.output, ...patch } })));
  const setCanonicalView = (patch: Partial<FigureViewState>) =>
    patchCanonical((document) => ({ ...document, plot: { ...document.plot, view: { ...document.plot.view, ...patch } } }));
  // Reads/writes route through the SAME merge the renderer uses (view +
  // publication delta), as a minimal write-delta — see canonicalOverrides.ts's
  // module doc for why a bare `publication.overrides` read/write was a bug.
  const effective = canonical
    ? effectiveFigureOverrides(canonicalView!, canonicalDocument?.publication?.overrides)
    : null;
  const setCanonicalOverrides = (next: FigureOverrides) =>
    patchCanonical((document) => ({
      ...document,
      publication: {
        ...document.publication,
        overrides: publicationOverridesDelta(effective!, next, document.publication?.overrides),
      },
    }));
  const setCanonicalStyle = (next: string, keepDpi = false) =>
    setCanonicalOutput({ stylePreset: next, ...(keepDpi || exportDpiFor(next) === undefined ? {} : { dpi: exportDpiFor(next) }) });
  const activeOverrides = effective ?? overrides;
  const setActiveOverrides = canonical ? setCanonicalOverrides : setOverrides;
  // Item 3: canonical x-breaks read/write through the unified home — see
  // canonicalOverrides.ts's effectiveXBreaks/migrateXBreaksPatch.
  const xBreaks = canonical ? effectiveXBreaks(canonicalDocument!) : undefined;
  const setXBreaks = canonical
    ? (next: [number, number][]) => patchCanonical((document) => migrateXBreaksPatch(document, next))
    : undefined;

  // F2.3b: per-series properties (color/width/mode, visibility, order) are
  // genuinely canonical PlotView fields (seriesStyles/hiddenChannels/
  // seriesOrder/seriesLabels) with no FigureOverrides equivalent -- unlike
  // legend/annotations/breaks above, they write straight through
  // setCanonicalView instead of the publication-overrides delta bridge, the
  // same way editElementText's title/xLabel/yLabel already do. Error-bar
  // DESIGNATIONS stay a read-only summary here -- editing them is the
  // separate Error columns group below (F2.3f).
  const seriesChannels = canonical && canonicalData && canonicalDocument
    ? effectiveChannels(
        canonicalData,
        canonicalDocument.bindings.yKeys,
        canonicalDocument.bindings.xKey,
        canonicalDataset?.channelRoles,
        canonicalView?.seriesOrder ?? null,
      )
    : [];
  // Moved to canonicalSeriesOps.ts (module-size pin) -- verbatim.
  const { setSeriesStyle, setSeriesHidden, moveSeries } = canonicalSeriesOps(canonicalView, seriesChannels, setCanonicalView);

  // F2.3c: drawn shapes (`document.plot.view.shapes`) are the SAME kind of
  // canonical-only PlotView field as F2.3b's series properties above -- no
  // FigureOverrides equivalent, so edits write straight through
  // setCanonicalView. Adding a NEW shape stays a Stage gesture (drag-to-draw
  // needs a live canvas); this only reaches editing/removing what's already
  // on the draft. Canonical-only: empty in legacy mode, same as seriesChannels.
  const shapes: readonly Shape[] = canonical ? canonicalView?.shapes ?? [] : [];
  const shapeRows = deriveShapeRows(shapes);
  const setShapeStyle = (id: string, patch: Partial<Omit<Shape, "id">>) =>
    setCanonicalView({ shapes: patchShapeList(shapes, id, patch) });
  const removeShape = (id: string) =>
    setCanonicalView({ shapes: removeShapeFromList(shapes, id) });

  // F2.3d: reference lines are the same canonical-only PlotView field as
  // F2.3b's series properties and F2.3c's shapes -- no FigureOverrides
  // equivalent, so edits write straight through setCanonicalView. Unlike
  // shapes, ADD belongs here too (axis + number needs no live canvas). Axis
  // stays read-only per row; see RefLinePropertiesPanel's doc.
  const refLines: readonly RefLine[] = canonical ? canonicalView?.refLines ?? [] : [];
  const setRefLineValue = (id: string, value: number) =>
    setCanonicalView({ refLines: patchRefLineList(refLines, id, { value, edge: undefined }) });
  const addRefLine = (axis: RefLine["axis"], value: number) =>
    setCanonicalView({ refLines: appendRefLine(refLines, axis, value) });
  const removeRefLine = (id: string) =>
    setCanonicalView({ refLines: removeRefLineFromList(refLines, id) });

  // F2.3j: region shades bundle from canonicalRegionShades.ts's
  // regionShadeBindings -- see that module's doc for why (this hook sits
  // close to its own size ceiling).
  const regionShadeOps = regionShadeBindings(canonical ? canonicalView?.regionShades ?? [] : [], setCanonicalView);

  // F2.3e axis tick formats + audit #5's page size: see canonicalPage.ts.
  const tickFmtOps = tickFormatBindings(setCanonicalView);
  const page = pageSetupBinding(canonicalView, setCanonicalView, livePage);

  // F2.3f: error-column bindings live on `document.bindings.errors`, not
  // the PlotView, so edits patch the document directly instead of routing
  // through setCanonicalView. Index is a binding's whole identity (no `id`
  // field -- canonicalErrors.ts's doc explains why).
  const errorBindings: readonly ErrorBinding[] = canonicalDocument?.bindings.errors ?? [];
  const setErrorBindings = (next: ErrorBinding[]) =>
    patchCanonical((document) => ({ ...document, bindings: { ...document.bindings, errors: next } }));
  const patchErrorBinding = (index: number, patch: Partial<Omit<ErrorBinding, "channel">>) =>
    setErrorBindings(patchErrorBindingList(errorBindings, index, patch));
  const addErrorBinding = (channel: number, target: number, axis: ErrorBinding["axis"], side: ErrorSide) =>
    setErrorBindings(appendErrorBinding(errorBindings, channel, target, axis, side));
  const removeErrorBinding = (index: number) =>
    setErrorBindings(removeErrorBindingFromList(errorBindings, index));
  const detectErrorBindings = () => canonicalData && setErrorBindings(inferErrorBindings(canonicalData, true));

  // F2.3g: channel membership (X axis, each other channel's Y/Y2/not-plotted
  // state) lives on `document.bindings` too -- same "not the PlotView" shape
  // as F2.3f's error bindings. Guards mirror ChannelsCard's `toggle`/
  // `toggleAxis` (canonicalChannels.ts); a rejected toggle returns the SAME
  // object, so the wrapper below skips the patch (and its history entry).
  const channelBindings: ChannelMembership = {
    xKey: canonicalDocument?.bindings.xKey ?? null, yKeys: canonicalDocument?.bindings.yKeys ?? null, y2Keys: canonicalDocument?.bindings.y2Keys ?? null,
  };
  const channelFallback = canonicalData ? defaultDenseChannels(canonicalData, channelBindings.xKey) : [];
  const setChannelBindings = (patch: Partial<ChannelMembership>) =>
    patchCanonical((document) => ({ ...document, bindings: { ...document.bindings, ...patch } }));
  const setChannelXKey = (xKey: number | null) => setChannelBindings({ xKey });
  const toggleChannelY = (channel: number) => {
    const next = toggleChannelPlotted(channelBindings, channel, channelFallback);
    if (next !== channelBindings) setChannelBindings(next);
  };
  const toggleChannelY2 = (channel: number) => {
    const next = toggleChannelSecondary(channelBindings, channel, channelFallback);
    if (next !== channelBindings) setChannelBindings(next);
  };

  // Group/facet bindings live on the canonical document, not PlotView.
  const groupKey = canonicalDocument?.bindings.groupKey ?? null;
  const setGroupKey = (next: number | null) => patchCanonical((document) => ({ ...document, bindings: { ...document.bindings, groupKey: next } }));
  const facetKey = canonicalDocument?.bindings.facetKey ?? null;
  const setFacetKey = (next: number | null) => patchCanonical((document) => withFacetKey(document, next));
  const clearFacet = () => patchCanonical(withoutFacet);
  // The request spec shared by the preview (PNG) and the export (chosen format) —
  // mirrors the on-screen plot: channel selection, log scales, per-series styles.
  const data = canonical ? canonicalData : (frozenData ?? active?.data ?? null);
  const effXKey = docXKey !== undefined ? docXKey : (xKey ?? null);
  const effYKeys = docYKeys !== undefined ? docYKeys : yKeys;
  const effXScale = docScales?.x ?? xScale;
  const effYScale = docScales?.y ?? yScale;
  // The whole legacy field set as ONE object, so the preview request and the
  // "Save as figure" doc are built from the same picks by construction — see
  // legacyFigure.ts's module doc.
  const legacyState = useMemo<LegacyFigureState>(() => ({
    data, liveDataset: canonical || frozenData ? null : active, xKey: effXKey, yKeys: effYKeys, xScale: effXScale, yScale: effYScale,
    xFmt, yFmt, style, overrides, title, xLabel, yLabel, seriesStyles, docSeriesStyles, docGroupCol, defaultTrace, plotTemplate, defaultLineWidth,
    y2: docScales === undefined ? liveY2 : null, // a re-opened FigureDoc carries no y2
    pageSetup: livePage.pageSetup,
  }), [
    data, effXKey, effYKeys, effXScale, effYScale, xFmt, yFmt, style, overrides, title, xLabel, yLabel,
    seriesStyles, docSeriesStyles, docGroupCol, docScales, liveY2, canonical, frozenData, active, defaultTrace, plotTemplate, defaultLineWidth, livePage.pageSetup,
  ]);
  const legacySpec = useMemo(() => buildLegacyPreviewSpec(legacyState, excludedDisplay), [legacyState, excludedDisplay]);
  // Item 2 / F2.1g: y2 min/max need a secondary axis to apply to (gateY2Overrides
  // drops y2_lim otherwise). Legacy reads the REQUEST, so controls and wire agree.
  const hasY2 = canonical ? (canonicalDocument?.bindings.y2Keys?.length ?? 0) > 0 : (legacySpec?.y2_keys?.length ?? 0) > 0;
  const canonicalSpec = canonicalReadiness?.state === "ready"
    ? canonicalReadiness.spec
    : null;
  const spec = canonical ? canonicalSpec : legacySpec;
  // Debounced PNG preview + hit-map — see usePreviewRender's module doc.
  const { preview, hitmap, error, busy, previewDpi } = usePreviewRender(spec, canonical);
  // A window-target session outlives its target window closing/unfocusing
  // (windows.ts's closeWindow clears the common case, but a session can still
  // be left pointing at a background window — applyFigurePublicationEdit's
  // window bridge requires the EXACT focused window, so Apply would otherwise
  // silently no-op forever). `target === "new-editable"` short-circuits this
  // to false — that path has no window to lose.
  const targetBlocked = publicationSession?.target === "window" && (
    !plotWindows.some((w) => w.id === publicationSession.windowId) ||
    focusedWindowId !== publicationSession.windowId
  );
  // Item 1: catch a Stage edit made behind the open, non-modal dialog on THIS
  // render rather than only via a rejected Apply (staleBaseline, above). MUST
  // stay a real subscription, never a `useApp.getState()` read — the live
  // document derives from view SINGLETONS this hook selects on none of; see
  // canonicalSession.ts's selectSessionLiveDrifted for what that let through.
  const liveDrifted = useApp(selectSessionLiveDrifted), exportStale = useApp(selectSessionExportStale); // UX-H: never export a stale snapshot
  const canApply = !targetBlocked && !publicationSession?.staleBaseline && !liveDrifted && canonicalReadiness?.state === "ready" && (
    publicationSession?.target === "new-editable" || (
      publicationSession !== null && JSON.stringify(publicationSession.baseline) !== JSON.stringify(publicationSession.draft)
    )
  );
  const applyBlockedReason = targetBlocked
    ? "focus the previewed graph window to apply"
    : publicationSession?.staleBaseline || liveDrifted
    ? "the graph changed while previewing — Cancel and reopen Export figure to pick up the changes"
    : null;

  // Save the current configuration as a named FigureDoc (#12). Live docs
  // reference the dataset by id; frozen docs carry the data snapshot.
  function saveAsFigure(name: string, live: boolean): void {
    const doc = buildLegacyFigureDoc(
      legacyState,
      { id: nextFigureDocId(), name, datasetId: active?.id ?? null, live },
      { fmt, dpi },
    );
    if (doc) addFigureDoc(doc);
  }

  // User graph templates (#15) — and, since figures-audit B2, on a canonical
  // draft too (style preset, publication overrides, Stage format).
  const templates = useGraphTemplates({
    legacy: legacyState, setStyle, setOverrides, setDocSeriesStyles, setStatus,
    canonical: canonical && canonicalDocument && canonicalView ? {
      style: canonicalDocument.output.stylePreset,
      overrides: activeOverrides,
      view: canonicalView,
      plotted: seriesChannels,
      setStyle: setCanonicalStyle,
      setOverrides: setCanonicalOverrides,
      setView: setCanonicalView,
    } : null,
  });

  // ── Preview interactions (#13/#14) ────────────────────────────────────
  // Dispatch lives in previewSelect.ts (moved out to fund F2.3h's grouping
  // panel, same "extract first" move previewDrag.ts made for dragElement);
  // these are thin wrappers binding the hook's live state.
  const previewSelectDeps = {
    setFocusGroup, setFocusNonce, canonical, canonicalView, setCanonicalView,
    title, setTitle, xLabel, setXLabel, yLabel, setYLabel,
  };
  const selectElement = (id: string): void => selectPreviewElement(previewSelectDeps, id);
  const editElementText = (id: string, value: string): void =>
    editPreviewElementText(previewSelectDeps, id, value);
  const textOf = (id: string): string => previewElementText(previewSelectDeps, id);

  /** Drag-to-place commit map — the dispatch lives in previewDrag.ts (moved
   *  whole when the F2.4e+F2.3f merge hit this module's size pin); this
   *  wrapper only binds the hook's live state. */
  const dragElement = (id: string, px: number, py: number, startPx?: number, startPy?: number): void =>
    dragPreviewElement(
      { hitmap, activeOverrides, setActiveOverrides, refLines, setRefLineValue, shapes, setShapeStyle },
      id, px, py, startPx, startPy,
    );

  /** Export commit — the dispatch lives in previewExport.ts (moved whole
   *  when F2.3g's channel wiring hit this module's size pin, the same move
   *  dragElement's previewDrag.ts made); this wrapper only binds the hook's
   *  live state. */
  const exportNow = (): Promise<void> =>
    exportPreviewFigure({
      canonicalDocument, canonicalReadiness, canonicalDataset, spec, legacyState, frozenData, active, fmt, dpi, rasterDense, autoSeriesStyles: cyclesStyles, tickHints: sessionTickHints(useApp.getState()), setStatus,
    });

  return {
    active,
    savedFitNote: fullFit.note, // the preview draws without a saved display fit until its full curve loads
    fmt: canonicalDocument?.output.format ?? fmt,
    setFmt: canonical ? (next: string) => setCanonicalOutput({ format: next }) : setFmt,
    style: canonicalDocument?.output.stylePreset ?? style,
    setStyle: withPresetPage(canonical ? setCanonicalStyle : setStyle, page),
    dpi: canonicalDocument?.output.dpi ?? dpi,
    setDpi: canonical ? (next: number) => setCanonicalOutput({ dpi: next }) : setDpi,
    title: canonicalView?.plotTitle ?? title,
    setTitle: canonical ? (next: string) => setCanonicalView({ plotTitle: next }) : setTitle,
    xLabel: canonicalView?.xAxisLabel ?? xLabel,
    setXLabel: canonical ? (next: string) => setCanonicalView({ xAxisLabel: next }) : setXLabel,
    yLabel: canonicalView?.yAxisLabel ?? yLabel,
    setYLabel: canonical ? (next: string) => setCanonicalView({ yAxisLabel: next }) : setYLabel,
    preview, previewDpi, rasterDense, setRasterDense, hasPeaks: marks.has,
    error: canonicalReadiness?.state === "ready" || !canonicalReadiness
      ? error
      : canonicalReadiness.error,
    canonicalReadiness: canonicalReadiness?.state ?? null,
    canExport: !canonical || (canonicalReadiness?.state === "ready" && !exportStale), exportStale,
    busy,
    exportNow,
    overrides: activeOverrides,
    setOverrides: setActiveOverrides,
    hasY2,
    facetActive: canonicalDocument?.bindings.facetKey != null,
    clearFacet,
    xBreaks,
    setXBreaks,
    // F2.3b: canonical-only (empty/no-op in legacy mode — see the field doc above).
    seriesChannels,
    seriesStyles: canonicalView?.seriesStyles ?? {},
    hiddenChannels: canonicalView?.hiddenChannels ?? [],
    seriesLabels: canonicalView?.seriesLabels ?? {},
    seriesErrors: canonicalDocument?.bindings.errors ?? [],
    setSeriesStyle,
    setSeriesHidden,
    moveSeries,
    // F2.3c: canonical-only (empty in legacy mode — see the field doc above).
    shapes,
    shapeRows,
    setShapeStyle,
    removeShape,
    // F2.3d: canonical-only (empty/no-op in legacy mode — see the field doc above).
    refLines,
    setRefLineValue,
    addRefLine,
    removeRefLine,
    // F2.3j: canonical-only (empty/no-op in legacy mode).
    ...regionShadeOps,
    // F2.3e: canonical-only. The fmt values fall back to the live singletons in
    // legacy mode so the panel can render there too, read-only-ish (the legacy
    // request already sends the live xFmt/yFmt — see legacyFigure.ts).
    canonicalXFmt: canonicalView?.xFmt ?? xFmt,
    canonicalYFmt: canonicalView?.yFmt ?? yFmt,
    canonicalY2Fmt: canonicalView?.y2Fmt ?? null,
    xIsDate: xAxisIsDate(data?.metadata, (canonicalView?.xFmt ?? xFmt).mode),
    xIsClock: xAxisIsClock(data?.metadata, (canonicalView?.xFmt ?? xFmt).mode),
    ...tickFmtOps,
    ...page,
    // F2.3f: canonical-only (empty/no-op in legacy mode — see the field doc above).
    errorBindings,
    patchErrorBinding,
    addErrorBinding,
    removeErrorBinding,
    detectErrorBindings,
    // F2.3g: canonical-only channel membership (empty/no-op in legacy mode).
    channelXKey: channelBindings.xKey,
    channelYKeys: channelBindings.yKeys,
    channelY2Keys: channelBindings.y2Keys,
    channelFallbackYKeys: channelFallback,
    channelRoles: canonicalDataset?.channelRoles,
    setChannelXKey,
    toggleChannelY,
    toggleChannelY2,
    // F2.3h: canonical-only (null/no-op in legacy mode — see setGroupKey's doc above).
    groupKey, setGroupKey,
    facetKey, setFacetKey,
    data,
    hitmap,
    focusGroup,
    focusNonce,
    selectElement,
    editElementText,
    textOf,
    dragElement,
    frozen: canonicalDocument?.data.mode === "frozen" || frozenData !== null,
    canonical,
    documentName: canonicalDocument?.name ?? null,
    publicationTarget: publicationSession?.target ?? null,
    dirty: figurePublicationDirty(publicationSession), // the same test Cancel asks (figures audit #16)
    canApply,
    applyBlockedReason,
    apply: applyFigurePublicationEdit,
    cancel: cancelFigurePublicationEdit,
    saveAsFigure,
    ...templates,
  };
}
