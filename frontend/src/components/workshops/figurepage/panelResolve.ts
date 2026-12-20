// Panel-source resolution + single-panel spec-building for the Figure Page
// composer (GOTO #4). Extracted out of useFigurePage.ts (FIGURE_AUTHORING_
// WORKFLOW_PLAN F3.4 size discipline: the hook had grown to 736 lines, flagged
// but not acted on by F3.3's log) — these are pure/module-level functions with
// no React state of their own; they read the store fresh via `useApp.getState()`
// or take an explicit `AppState` snapshot, exactly like they did inline. Moving
// them changes nothing about behavior, only where the code lives.
//
// F3.6 "unified export from PageDocument": `panelFigure`'s "window" branch
// used to hand-assemble a REDUCED FigureSpec from a handful of PlotView
// fields (x/y key, scale, fmt, step, title, labels, series styles only) —
// exactly the "parallel ad-hoc spec assembly" the plan calls out, and a real
// fidelity gap: every open plot window has carried a canonical FigureDocument
// since F1 (`PlotWindow.document`, kept in sync by `syncPlotWindow`), so the
// reduced spec was silently dropping error bars, secondary-axis state,
// grouping, axis breaks, and publication overrides that the SAME window
// would export/copy/preview correctly once saved+reopened as a "figure"-kind
// panel. It now resolves through the exact same `buildFigureSpecFromDocument`
// adapter the "figure" branch already uses, so a window-sourced panel and its
// post-save "figure"-sourced reincarnation render identically — the round-
// trip property the F3 exit criterion names ("save -> close -> reopen ->
// export retains every ... visual setting"). At the time, the "figdoc"
// (legacy Publication figure) branch was left UNCHANGED: F1 never gave that
// kind a FigureDocument counterpart at all (F3.1's log), so there was no
// canonical adapter to route it through yet — documented then as a
// pre-existing gap this slice did not close.
//
// F3.6 also adds `buildPageSpecFromDocument`: the same resolve-and-build path
// applied to a SAVED `PageDocument` directly (Library "Export…"), so a page
// can be exported without reopening it into the workshop session.
//
// Post-F3.6 follow-up: the "figdoc" branch is no longer the holdout above —
// it converts through `figureDocumentFromLegacyFigureDoc` (the exact
// converter F2.1c explicit-promotion already uses,
// `lib/figureDocumentPublication.ts`) and then resolves through the SAME
// `buildFigureSpecFromDocument` adapter the "figure"/"window" branches use.
// This closes the same most-reduced-spec problem F3.6 fixed for "window"
// sources (no x_fmt/y_fmt, no y2, no error spans, no hidden-series/order, no
// view decor) plus the "MAIN #24 no saved tick format" gap that lived in
// this branch's old hand-built return — a figdoc-sourced panel now renders
// with the same fidelity a promoted (editable) copy of that figure already
// has.

import { rowStateIdentity } from "../../../lib/rowstate";
import { type FigureSpec } from "../../../lib/api/figures";
import { type PagePanelSpec } from "../../../lib/api";
import type { FigurePageSpec } from "../../../lib/api/figurePage";
import { exportPrefs } from "../../../lib/exportPrefs";
import type { FigureDocument } from "../../../lib/figureDocument";
import { figureDocumentFromLegacyFigureDoc } from "../../../lib/figureDocumentPublication";
import { savedOverlaysDroppedNotice } from "../../../lib/figureDocumentOverlaySpec";
import type { FigureOverrides } from "../../../lib/figureOverrides";
import { withFullSavedFit } from "../../../lib/figureSavedFit";
import { buildFigureSpecFromDocument, type ExcludedRowsGhoster } from "../../../lib/figureSpec";
import type { PanelSource } from "../../../lib/figurepageActions";
import type { PageDocument } from "../../../lib/pageDocument";
import { pagePanelLabels, resolvePagePanel } from "../../../lib/pageDocumentActions";
import { blockPanelSpec, sanitizePageBlock } from "../../../lib/pageBlock";
import { freePlacementIssue, hasPinned, pageSizeIn, panelPlaceFields } from "../../../lib/pageFreePlace";
import { withPageGreyscale } from "../../../lib/pageGreyscale";
import { withLinksByQuantity } from "../../../lib/pageLinkByQuantity";
import { type PlotWindow } from "../../../lib/plotview";
import { useApp, type AppState } from "../../../store/useApp";
import { statLibraryRefusal } from "../../../lib/figurePageStatSlots";

// PagePanelSpec is re-exported here only so callers that import panelFigure's
// return-adjacent types don't need a second import line; buildSpec (still in
// useFigurePage.ts, now via usePagePreviewExport.ts) is the only real
// consumer today.
export type { PagePanelSpec };

/** Resolve one assigned session source to the canonical FigureDocument id a
 *  persisted PageDocument panel would reference (F3.2: reference, don't
 *  flatten). A "figdoc" source is a legacy FigureDoc — F1 never gave it a
 *  FigureDocument counterpart, so it has no representable id yet (and never
 *  will, until it is explicitly converted to an editable copy). A "window"
 *  source resolves only once its document has actually been SAVED (present
 *  in `editableFigures`); an open-but-unsaved window's figure isn't
 *  reachable from a reopened page either, so it resolves to null rather than
 *  pretending a transient id is durable. A "figure" source (F3.3: a saved
 *  figure picked directly, or a reopened page's own hydrated panel) already
 *  IS a canonical id — pass it through UNCONDITIONALLY, even if the figure
 *  has since been deleted from `editableFigures`: Save must persist that
 *  reference as-is so it resolves through `resolvePagePanel` to "missing" on
 *  its next read (F3.2's fail-closed contract), the same as any other
 *  dangling reference, rather than silently emptying the panel. */
export function resolveSlotFigureId(
  source: PanelSource | null,
  plotWindows: readonly PlotWindow[],
  editableFigures: readonly FigureDocument[],
): string | null {
  if (!source) return null;
  if (source.kind === "figure") return source.id;
  if (source.kind === "figdoc") return null;
  const win = plotWindows.find((w) => w.id === source.id);
  const documentId = win && win.kind === "plot" ? win.document?.id : undefined;
  return documentId && editableFigures.some((figure) => figure.id === documentId) ? documentId : null;
}

/** A panel's saved fit / baseline / peaks it cannot carry, on the status line (fail closed, said). */
const droppedNote = (name: string) => (labels: string[]) =>
  useApp.getState().setStatus(`Figure page: ${savedOverlaysDroppedNotice(name, labels)}`);

/** x_breaks / margins / page_pad are single-figure-only (the page composer rejects them
 *  with a 422) — strip them from a saved override bag, keeping everything
 *  else. Shared by the "figdoc" and "figure" (F3.3) panel-source branches
 *  below, both of which embed a document's saved overrides into a panel. */
export function stripPageIncompatibleOverrides(
  saved: FigureOverrides | null | undefined,
): FigureOverrides | undefined {
  const { x_breaks: _xb, margins: _mg, page_pad: _pp, ...overrides } = saved ?? {};
  return Object.keys(overrides).length > 0 ? overrides : undefined;
}

/** UX9-G: a panel drawing ONE plain series gets no legend by default (its
 *  axis label already names it; the on-screen legend sat mid-data on the page).
 *  Left alone when anything makes a legend informative: several series, a
 *  secondary axis, a group/encoding/facet split, or a legend title. */
function hideSoloLegend(spec: FigureSpec, ov: FigureOverrides | undefined): FigureOverrides | undefined {
  const solo =
    spec.y_keys?.length === 1 &&
    !spec.y2_keys?.length &&
    spec.group_col === undefined &&
    !spec.encoding &&
    !spec.facets?.length;
  // A titled or hand-placed (dragged: `anchor`) legend is the user's choice.
  if (!solo || ov?.legend?.title || ov?.legend?.anchor || ov?.legend?.show === false) return ov;
  return { ...ov, legend: { ...ov?.legend, show: false } };
}

/** A page panel's figure: the overrides a page cannot honour dropped, and the
 *  Y3+ axes (gap audit 4 G11) too -- the page renderer draws Y1 / Y2 only, so
 *  those series land on Y1 (the spec's `y2_keys` already leaves them out), as
 *  the stack page does (`lib/stackPageExport.ts`). A page never fails over it;
 *  the status line says so. */
export function pagePanelSpec(spec: FigureSpec): FigureSpec {
  const { y_axes: extra, ...rest } = spec;
  if (extra?.length) useApp.getState().setStatus("Figure page: a panel's Y3+ axes are drawn on Y1 (a page panel draws Y1 and Y2 only)");
  return { ...rest, overrides: hideSoloLegend(rest, stripPageIncompatibleOverrides(spec.overrides)) };
}

/** Resolve one panel source into the single-figure payload the page route
 *  embeds. Reads through the store at call time: `windowsForSave()` so the
 *  FOCUSED window's live view is captured, `resolveDataset` so a pending
 *  (preview-only) dataset never exports small (#38 discipline). Returns null
 *  when the source can no longer render (window unbound, doc dataset gone,
 *  a figdoc that fails to convert or whose data is unavailable, or — F3.3's
 *  "figure" kind — the referenced editableFigures entry is gone, its live
 *  dataset is unavailable, or its FigureDocument->FigureSpec adapter rejects
 *  the document, e.g. a grouped figure with a secondary axis). */
export async function panelFigure(
  source: PanelSource,
  greyExcluded?: ExcludedRowsGhoster, // F4.2c (a): greyed vs omitted excluded rows
): Promise<FigureSpec | null> {
  const s = useApp.getState();
  const defaultTrace = s.defaultTrace; // the trace each source's canvas draws in
  if (source.kind === "figure") {
    const document = s.editableFigures.find((f) => f.id === source.id);
    if (!document) return null;
    if (document.data.mode === "live" && !document.bindings.datasetId) return null;
    const dataset =
      document.data.mode === "live" && document.bindings.datasetId
        ? await s.resolveDataset(document.bindings.datasetId)
        : undefined;
    if (document.data.mode === "live" && !dataset) return null;
    // F1.5's reversible FigureDocument -> FigureSpec adapter — the SAME path
    // Publication Preview's export/copy uses, so a page panel sourced from a
    // saved figure renders identically to opening that figure on its own.
    // It can throw (no visible series, a dataset mismatch, an unsupported
    // grouped+secondary-axis combination) — any such failure is exactly a
    // "this source can no longer render" case, same as a dead window/figdoc.
    try {
      const spec = buildFigureSpecFromDocument(await withFullSavedFit(document, dataset, useApp.getState().staleFits), dataset, document.name, { greyExcluded, defaultTrace, onDroppedOverlays: droppedNote(document.name), staleFits: useApp.getState().staleFits });
      return pagePanelSpec(spec);
    } catch {
      return null;
    }
  }
  if (source.kind === "window") {
    // F3.6: route through the SAME canonical adapter the "figure" branch
    // above uses, via the window's own bound FigureDocument (`win.document`
    // — every real window has one since F1; `windowsForSave()` also
    // freshens the FOCUSED window's document from its live view, mirroring
    // what it already does for `.view`). This closes the fidelity gap a
    // hand-assembled PlotView-only spec had (see the module header).
    const win = s.windowsForSave().find((w) => w.id === source.id);
    if (!win || win.kind !== "plot" || !win.document) return null;
    const document = win.document;
    // A window's document is always "live" (frozen documents belong to
    // kind:"snapshot" windows, which are never a page source) — it always
    // needs its bound dataset.
    const dataset = document.bindings.datasetId
      ? await s.resolveDataset(document.bindings.datasetId)
      : undefined;
    if (!dataset) return null;
    try {
      const spec = buildFigureSpecFromDocument(await withFullSavedFit(document, dataset, useApp.getState().staleFits), dataset, document.name, { greyExcluded, defaultTrace, onDroppedOverlays: droppedNote(document.name), staleFits: useApp.getState().staleFits });
      return pagePanelSpec(spec);
    } catch {
      return null;
    }
  }
  const doc = s.figureDocs.find((d) => d.id === source.id);
  if (!doc) return null;
  // Convert first, then resolve through the exact same adapter the "figure"/
  // "window" branches above use (see the module header). The converter
  // throws only for a frozen legacy doc with no snapshot -- the same
  // "can't render" outcome the pre-conversion branch reached below.
  let document: FigureDocument;
  try {
    document = figureDocumentFromLegacyFigureDoc(doc);
  } catch {
    return null;
  }
  // A converted figdoc is "live" only when the source was; a frozen one
  // always has its snapshot inline (guaranteed by the converter above) and
  // never needs a dataset lookup, mirroring the "figure" branch's handling
  // of a frozen editableFigures entry.
  const dataset =
    document.data.mode === "live" && document.bindings.datasetId
      ? await s.resolveDataset(document.bindings.datasetId)
      : undefined;
  if (document.data.mode === "live" && !dataset) return null;
  try {
    const spec = buildFigureSpecFromDocument(await withFullSavedFit(document, dataset, useApp.getState().staleFits), dataset, document.name, { greyExcluded, defaultTrace, onDroppedOverlays: droppedNote(document.name), staleFits: useApp.getState().staleFits });
    return pagePanelSpec(spec);
  } catch {
    return null;
  }
}

/** Preview invalidation (MAIN #8g): the flattened store inputs the assigned
 *  panels render from — EXACTLY the state `panelFigure` reads through the
 *  store (keep the two in sync), flattened so `useShallow` can compare it.
 *  Keying the preview effect on this re-renders the on-screen preview when
 *  the state under a slot changes (dataset corrected/recomputed, view
 *  edited, window closed/unbound, saved figure edited/deleted) and ONLY
 *  then — unrelated store churn (window moves/z, other datasets, selection)
 *  leaves the array shallow-equal and never re-fetches. This is the preview
 *  half of buildSpec's export-time guard (review 2026-07-11), which re-reads
 *  the same store state at export time.
 *
 *  F3.4/F3.6: the "figure" branch, and a NON-focused "window" branch, both
 *  track the DOCUMENT OBJECT (not just an id) — every store action that
 *  edits a saved editableFigures entry (`saveFigure`, Save As, rename,
 *  `applyFigurePublicationEdit` for a "new-editable" target,
 *  `duplicateEditableFigure`) replaces it with a new reference via
 *  `.map()`/spread, never mutates in place, and `syncPlotWindow` does the
 *  same for a window's own `.document` on every COMMITTED edit — so this
 *  dependency picks up any such change without maintaining a parallel field
 *  list. The FOCUSED window is deliberately different: its `.document` is
 *  stale until the edit commits (the live state rides the top-level
 *  singleton fields instead — see `windowsForSave()`'s doc), and calling
 *  `windowsForSave()` HERE to freshen it would be wrong even though
 *  `panelFigure` safely calls it at render/export time: this function runs
 *  inside a `useShallow` selector, which React's `useSyncExternalStore` may
 *  invoke several times per commit to verify a stable snapshot;
 *  `windowsForSave()` reconstructs the focused window's document via
 *  `structuredClone` on every call, so two calls in the same tick are never
 *  `===`, and React logs "getSnapshot should be cached" then loops until
 *  "Maximum update depth exceeded" (verified — this was the fix's own first,
 *  failing attempt). The focused branch below instead lists the live
 *  singleton fields directly (stable object/primitive references that only
 *  change when the store actually changes) — the same shape the pre-F3.6
 *  code used, extended with the fields the canonical adapter now also reads
 *  (error bindings, hidden/reordered series, secondary axis). */
export function panelRenderInputs(slots: { source: PanelSource | null }[], s: AppState): unknown[] {
  // Every panel's series draw in the default trace; a saved fit is refused
  // when its dataset is in `staleFits` (lib/figureDocumentOverlaySpec).
  const parts: unknown[] = [s.defaultTrace, s.staleFits, exportPrefs().peakMarkers];
  for (const { source } of slots) {
    if (!source) continue;
    if (source.kind === "block") continue; // content in the slot itself: the slots array is already a dependency
    if (source.kind === "window") {
      const win = s.plotWindows.find((w) => w.id === source.id);
      if (!win || win.kind !== "plot" || !win.document) {
        parts.push("gone"); // dead source — re-render so the guard surfaces it
        continue;
      }
      if (win.id === s.focusedWindowId) {
        parts.push(
          win.datasetId,
          ...boundRows(s, win.datasetId),
          s.xKey,
          s.yKeys,
          s.xScale,
          s.yScale,
          s.xFmt,
          s.yFmt,
          s.xStep,
          s.yStep,
          s.plotTitle,
          s.xAxisLabel,
          s.yAxisLabel,
          s.seriesStyles,
          s.errKeys,
          s.hiddenChannels,
          s.seriesOrder,
          s.y2Keys,
          s.y2Lim,
          s.y2Scale,
          s.y2Step,
          s.y2AxisLabel,
          s.axisLabelStyles,
          s.axisLabelOffsets,
          // Gap audit 4 G1: the colour gradient and every input its resolver and gate read
          // (the labels for value order, the view modes, the document's pins / encodings).
          s.seriesRamp,
          s.seriesLabels,
          s.groupKey,
          s.facetKey,
          win.document.publication?.seriesStyles,
          win.document.bindings.encoding,
          // Gap audit 5 lane C: `windowsForSave` folds the canvas' overlays into
          // the focused window's document (store/windowOverlays), so they render.
          s.fitOverlay,
          s.baselineOverlay,
        );
      } else {
        parts.push(
          win.document,
          ...boundRows(s, win.document.bindings.datasetId),
        );
      }
    } else if (source.kind === "figure") {
      // F3.3: mirrors the figdoc branch below — the document itself is
      // immutable (any edit replaces the reference), plus its live dataset.
      const document = s.editableFigures.find((f) => f.id === source.id);
      if (!document) {
        parts.push("gone");
        continue;
      }
      parts.push(
        document,
        ...boundRows(s, document.data.mode === "live" ? document.bindings.datasetId : null),
      );
    } else {
      const doc = s.figureDocs.find((d) => d.id === source.id);
      if (!doc) {
        parts.push("gone");
        continue;
      }
      parts.push(
        doc, // records are immutable — any config/name edit replaces it
        doc.live && doc.datasetId
          ? s.datasets.find((d) => d.id === doc.datasetId)?.data
          : null,
      );
    }
  }
  return parts;
}

/** A bound dataset's data AND the row state a saved fit is checked against
 *  (lib/figureOverlays.overlayRowsKey): an exclusion, filter or re-designation
 *  must re-render the panel too (review L2). Stable references only. */
function boundRows(s: AppState, datasetId: string | null): unknown[] {
  const ds = datasetId ? s.datasets.find((d) => d.id === datasetId) : undefined;
  return [...rowStateIdentity(ds), ds?.columnDesignations, ds?.channelRoles, ds?.channelTypes];
}

/** F3.6 "export a saved page without reopening it": resolve a SAVED
 *  `PageDocument` directly into the page route's spec (sans fmt/dpi — the
 *  caller's own choice, same convention as `buildSpec`'s session
 *  equivalent), without hydrating a workshop session first. Reuses the exact
 *  `resolvePagePanel`/`buildFigureSpecFromDocument` path a reopened session's
 *  "figure"-kind panels already resolve through (F3.3), so a Library
 *  "Export…" action produces the SAME output opening the page would.
 *
 *  Fail-closed (F3.2): a "missing" panel (a dangling `figureId`) or a figure
 *  whose adapter rejects it (dataset gone, unsupported grouped+secondary-axis
 *  combination) throws naming the panel's own previewed label, rather than
 *  silently skipping it and exporting a smaller page. Returns null only when
 *  every panel is genuinely empty (nothing to export). */
export async function buildPageSpecFromDocument(
  pageDoc: PageDocument,
  figures: readonly FigureDocument[],
  greyExcluded?: ExcludedRowsGhoster, // F4.2c (a): greyed vs omitted excluded rows
): Promise<FigurePageSpec | null> {
  const labels = pagePanelLabels(pageDoc.panels, pageDoc.output.labelFormat);
  const defaultTrace = useApp.getState().defaultTrace;
  const panels: PagePanelSpec[] = [];
  // Pinned panels stand at their rects, so the page needs the size the window draws (as `buildSpec` sends it)
  const free = pageDoc.layout.placement === "free";
  const filled = pageDoc.panels.map((p) => ({ ...p, source: p.figureId || p.block ? { kind: "figure" as const, id: p.figureId ?? "", name: "" } : null }));
  const size = hasPinned(filled, free) ? pageSizeIn(pageDoc.output.stylePreset, pageDoc.rows) : null;
  if (hasPinned(filled, free)) {
    const issue = size ? freePlacementIssue(filled, pageDoc.rows, pageDoc.cols, free) : `the "${pageDoc.output.stylePreset}" style has no page size to place panels on`;
    if (issue) throw new Error(issue);
  }
  for (let i = 0; i < pageDoc.panels.length; i++) {
    const panel = pageDoc.panels[i];
    if (panel.block) {
      // A snapshot block: validated here, printed from the page's own copy (never looked up)
      const block = sanitizePageBlock(panel.block);
      if (!block) throw new Error(`panel ${labels[i] || `#${i + 1}`}: its block cannot be read - open the page to clear it`);
      panels.push({
        ...blockPanelSpec(block), ...panelPlaceFields(panel, i, pageDoc.rows, pageDoc.cols, free),
        ...(panel.label !== null ? { label: panel.label } : {}), ...(panel.title !== null ? { title: panel.title } : {}),
      });
      continue;
    }
    const resolution = resolvePagePanel(panel, figures);
    if (resolution.status === "empty") continue;
    const label = labels[i] || `#${i + 1}`;
    if (resolution.status === "missing") {
      throw new Error(`panel ${label}: referenced figure no longer exists — open the page to clear or reassign it`);
    }
    const document = resolution.figure;
    const statRefusal = statLibraryRefusal(document);
    if (statRefusal) throw new Error(`panel ${label}: ${statRefusal}`);
    const dataset =
      document.data.mode === "live" && document.bindings.datasetId
        ? await useApp.getState().resolveDataset(document.bindings.datasetId)
        : undefined;
    if (document.data.mode === "live" && !dataset) {
      throw new Error(`panel ${label}: "${document.name}" is missing its dataset — open the page to clear or reassign it`);
    }
    let figure: FigureSpec;
    try {
      const spec = buildFigureSpecFromDocument(await withFullSavedFit(document, dataset, useApp.getState().staleFits), dataset, document.name, { greyExcluded, defaultTrace, onDroppedOverlays: droppedNote(document.name), staleFits: useApp.getState().staleFits });
      figure = pagePanelSpec(spec);
    } catch (e) {
      throw new Error(
        `panel ${label}: "${document.name}" can't be rendered — ${e instanceof Error ? e.message : "error"}`,
      );
    }
    panels.push({
      figure,
      ...panelPlaceFields(panel, i, pageDoc.rows, pageDoc.cols, free),
      ...(panel.label !== null ? { label: panel.label } : {}),
      ...(panel.title !== null ? { title: panel.title } : {}),
    });
  }
  if (panels.length === 0) return null;
  // P3.3: the saved page's own page-wide print-safe choice reaches every
  // panel here, so Library's export-without-reopening honours it exactly as
  // the composer's own export does (withPageGreyscale is an identity when
  // off/absent -- see its doc).
  const built = withPageGreyscale(
    {
      rows: pageDoc.rows,
      cols: pageDoc.cols,
      panels,
      style: pageDoc.output.stylePreset,
      label_format: pageDoc.output.labelFormat,
      label_pos: pageDoc.output.labelPos,
      row_gap: pageDoc.layout.rowGap,
      col_gap: pageDoc.layout.colGap,
      link_x: pageDoc.layout.linkX,
      link_y: pageDoc.layout.linkY,
      align_labels: pageDoc.layout.alignLabels,
      ...(pageDoc.layout.sharedAxes ? { shared_axes: true } : {}),
      ...(pageDoc.layout.pageLegend ? { page_legend: true } : {}),
      resize_mode: pageDoc.layout.resizeMode,
      ...(size ? { width_in: size[0], height_in: size[1] } : {}),
    },
    pageDoc.output.greyscale,
  );
  return withLinksByQuantity(built).spec; // page-wide Link X / Y join only panels of the same quantity
}
