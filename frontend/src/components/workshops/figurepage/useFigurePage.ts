// Figure page composer state hook (GOTO #4). Holds the page grid (rows x
// cols of slots), the panel sources assigned into them (open plot windows
// and/or saved Library figures), and the page-level options (style preset,
// label format/position, export format + DPI). The heavy composition is the
// matplotlib route — this is a thin WYSIWYG layer on it, the figure-builder
// pattern applied to N panels.
//
// FIGURE_AUTHORING_WORKFLOW_PLAN F3.1: the grid geometry + output settings
// are held as one PageDocument draft (lib/pageDocument.ts) instead of loose
// parallel useStates, and `pageDocument` exposes the full persistable
// projection (panels resolved to canonical FigureDocument ids where
// possible).
//
// F3.3: Save/Save As now write that projection into the store's `pages`
// library (store/pageDocuments.ts), and a saved page can be reopened. See
// usePageLifecycle.ts for the save/dirty/reopen mechanics (F3.4 extracted
// this hook's save-lifecycle half out to keep this file from re-growing past
// its pre-F3.4 size — see that module's header for the split rationale).
// panelResolve.ts holds the panel-source resolution + single-panel spec-
// building helpers (`panelFigure`/`panelRenderInputs`), extracted the same
// pass. F3.6 extracted the debounced preview + export + clipboard-copy half
// (the ONE `buildSpec` derivation and its three consumers) to
// usePagePreviewExport.ts — this hook was already at 483/500, flagged by
// F3.5's log; see that module's header for what moved and why.

import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";

import { docRenderable } from "../../../lib/figuredoc";
import { PAGE_MAX_GRID, type PageLabelFormat, type PageLabelPosition } from "../../../lib/figurepage";
import {
  assignSlot,
  clearSlot,
  coveredSlots,
  emptySlots,
  filledCount,
  fitGrid,
  moveSlot as swapSlots,
  patchSlot,
  resizeSlots,
  resolvePanelSource,
  type PageSlot,
  type PanelSource,
  type PanelSourceStatus,
} from "../../../lib/figurepageActions";
import { resizeGrid } from "../../../lib/figurepageReflow";
import { sanitizeLayout, type PageDocument, type PageLayoutSettings } from "../../../lib/pageDocument";
import { createPageDocument } from "../../../lib/pageDocumentActions";
import { is2DMap } from "../../../lib/mapdata";
import { frontPlotSource } from "../../../lib/figurePagePrefill";
import { displayedWindowTitle } from "../../../lib/plotview";
import { foldHistory, historyMark } from "../../../store/foldHistory";
import { openNewGraph } from "../../../store/windowDefaults";
import { readPageSession } from "../../../store/pageSessionOps";
import { useApp } from "../../../store/useApp";
import { exportDpiFor } from "../../../lib/exportPrefs";
import { slotBlock } from "../../../lib/pageBlockSlots";
import { freeSlotLabels, hasPinned } from "../../../lib/pageFreePlace";
import { usePageBlocks } from "./usePageBlocks";
import { usePageFreePlacement } from "./usePageFreePlacement";
import { usePageSession } from "./usePageSession";
import { usePanelActions } from "./usePanelActions";
import { usePageLifecycle } from "./usePageLifecycle";
import { usePagePreviewExport } from "./usePagePreviewExport";
import { useStatSlots } from "./useStatSlots";
import "../../../store/figureLifecycleReady";

// F3.3: a FRESH id per mount (never a shared literal) — this hook has at most
// one page open at a time (mirrors Publication Preview's one-session rule),
// but `savePage` upserts `pages` BY ID, so two DIFFERENT never-saved sessions
// sharing one constant id would make the second session's first Save
// silently overwrite whatever the first session had already saved under it.
// A per-mount counter costs nothing and closes that hole outright.
let _draftSeq = 0;
const nextDraftId = (): string => `figurepage-draft-${Date.now().toString(36)}-${++_draftSeq}`;

export function useFigurePage() {
  const plotWindows = useApp((s) => s.plotWindows);
  const datasets = useApp((s) => s.datasets);
  const figureDocs = useApp((s) => s.figureDocs);
  const editableFigures = useApp((s) => s.editableFigures);
  const setStatus = useApp((s) => s.setStatus);

  // F3.1: the grid geometry + output settings live in ONE PageDocument draft
  // (lib/pageDocument.ts) instead of loose parallel useStates — rows/cols/
  // style/fmt/dpi/label format+position are all `draft` fields now; `panels`
  // is resolved separately (see usePageLifecycle's `pageDocument`) since a
  // session source can reference a still-unsaved window, which a persisted
  // document can't. The draft and the slots live in the STORE (usePageSession.ts), so each edit below
  // is one undo step: every setter goes through `session.edit(label, key, change)`.
  // The plot in front is panel 1, so a two-panel figure needs one more click, not three (a reopened
  // page, `pageDocSeed`, replaces the grid in usePageLifecycle's effect).
  const session = usePageSession(() => {
    const first = useApp.getState().pageDocSeed ? null : frontPlotSource(useApp.getState());
    return {
      draft: createPageDocument({ id: nextDraftId(), name: "Untitled page", rows: 1, cols: 2 }),
      slots: emptySlots(1, 2).map((slot, i) => (i === 0 && first ? { ...slot, source: first } : slot)),
    };
  });
  const { draft, slots, edit } = session;
  const rows = draft.rows;
  const cols = draft.cols;
  const labelFormat = draft.output.labelFormat;
  const labelPos = draft.output.labelPos;
  const style = draft.output.stylePreset;
  const fmt = draft.output.format;
  const dpi = draft.output.dpi;
  // P3.3: absent === off (PageOutputSettings.greyscale's own doc) -- surfaced
  // to the view as a plain boolean so the checkbox never sees `undefined`.
  const greyscale = draft.output.greyscale ?? false;
  const layout = useMemo(() => sanitizeLayout(draft.layout), [draft.layout]); // F3.5; never a missing field (a seeded page may lack gaps)
  const free = layout.placement === "free";

  const [selected, setSelectedState] = useState<number | null>(null);
  const pickedNow = useRef<number | null>(null); // the newest pick, for a click that lands before the next render (assignToNext)
  const setSelected = useCallback((a: SetStateAction<number | null>): void => {
    pickedNow.current = typeof a === "function" ? a(pickedNow.current) : a;
    setSelectedState(pickedNow.current);
  }, []);
  useEffect(() => {
    if (selected !== null && selected >= slots.length) setSelected(null); // an undo that shrank the grid
  }, [selected, setSelected, slots.length]);
  // UX9-G: the grid auto-fits the panel count (1x2 to start, growing as
  // sources are assigned) until the user sets rows/cols themselves.
  const [gridTouched, setGridTouched] = useState(false);

  const blocks = usePageBlocks(slots, edit, rows, cols, selected, setSelected, setStatus);
  const lifecycle = usePageLifecycle(draft, session.setDraft, slots, setSelected, session.restart);
  // F3.6: the ONE spec-derivation path (buildSpec) plus preview/export/copy —
  // see usePagePreviewExport.ts's header for why this extracted out.
  const pv = usePagePreviewExport(slots, {
    rows, cols, style, labelFormat, labelPos, layout, fmt, dpi, greyscale,
  });
  const labels = useMemo(
    () => (hasPinned(slots, free) ? freeSlotLabels(slots, labelFormat, rows, cols, free) : lifecycle.labels), // a mixed page counts by position
    [free, slots, labelFormat, rows, cols, lifecycle.labels],
  );
  const statSlots = useStatSlots(slots); // the statistics figures among the slots: StatSlotProbes mounts their stages
  const placement = usePageFreePlacement(slots, rows, cols, layout, edit);

  const datasetIds = useMemo(() => new Set(datasets.map((dataset) => dataset.id)), [datasets]);

  // Panel sources: open (live, dataset-bound) plot windows + renderable
  // saved Library figures. Snapshot/worksheet/map windows are not plots.
  const windowSources = useMemo<PanelSource[]>(
    () =>
      plotWindows
        .filter((w) => w.kind === "plot" && w.datasetId !== null)
        .map((w) => ({ kind: "window", id: w.id, name: displayedWindowTitle(w, datasets) })),
    [plotWindows, datasets],
  );
  const docSources = useMemo<PanelSource[]>(
    () =>
      figureDocs
        .filter((document) => docRenderable(document, datasetIds))
        .map((document) => ({ kind: "figdoc", id: document.id, name: document.name })),
    [figureDocs, datasetIds],
  );
  // F3.3: saved canonical figures, pickable directly (not just via an open
  // window that happens to have been saved) — also how a reopened page's
  // panels are named once hydrated. Only renderable ones are offered,
  // mirroring docSources' docRenderable filter (the same "ok" test
  // resolvePanelSource applies once assigned).
  const figureSources = useMemo<PanelSource[]>(
    () =>
      editableFigures
        .filter((document) =>
          document.data.mode === "live"
            ? document.bindings.datasetId !== null && datasetIds.has(document.bindings.datasetId)
            : document.data.snapshot !== undefined,
        )
        .map((document) => ({ kind: "figure", id: document.id, name: document.name })),
    [editableFigures, datasetIds],
  );

  // UX8-C: every plottable dataset is a source too, not only the ones that
  // happen to have an open window (4 datasets offered 1 source). Picking one
  // binds the slot to that dataset's plot window, opening one (unfocused)
  // when none exists, so the slot renders through the same "window" path.
  const datasetSources = useMemo(
    () => datasets.filter((d) => !is2DMap(d.data)).map((d) => ({ id: d.id, name: d.name })),
    [datasets],
  );
  /** No free slot (nor, when `replaceOk`, a selected one to replace) for a new panel: say so instead of
   *  opening a stray window + undo step. */
  const coveredBy = coveredSlots(slots, rows, cols); // slots a neighbour's span covers are not free
  const isFree = (slot: PageSlot, j = slots.indexOf(slot)) => slot.source === null && !coveredBy.has(j);
  function pageIsFull(replaceOk = true): boolean {
    if (canAutoGrow() || (replaceOk && selected !== null) || slots.some(isFree)) return false;
    setStatus(`every slot is full: ${replaceOk ? "select one to replace, or " : ""}add a row/column`);
    return true;
  }
  /** "Add this plot again": a second panel from the same file is a second plot WINDOW (one window fills one
   *  slot), so copy the selected panel's window (else the last window panel) and put the copy in the next slot. */
  const againSource = (selected !== null && slots[selected]?.source?.kind === "window" ? slots[selected].source : null)
    ?? [...slots].reverse().find((slot) => slot.source?.kind === "window")?.source ?? null;
  function addPlotAgain(): void {
    if (!againSource || pageIsFull(false)) return; // a copy never replaces a panel the user has
    const id = useApp.getState().duplicateWindow(againSource.id);
    const win = id ? useApp.getState().plotWindows.find((w) => w.id === id) : undefined;
    if (win) assignToNext({ kind: "window", id: win.id, name: displayedWindowTitle(win, useApp.getState().datasets) });
  }
  function assignDataset(datasetId: string): void {
    if (pageIsFull()) return;
    const s = useApp.getState();
    const shown = s.plotWindows.find((w) => w.kind === "plot" && w.datasetId === datasetId);
    const mark = historyMark();
    const winId = shown?.id ?? openNewGraph(s, datasetId);
    const after = useApp.getState();
    const win = after.plotWindows.find((w) => w.id === winId);
    if (win) assignToNext({ kind: "window", id: win.id, name: displayedWindowTitle(win, after.datasets) });
    if (!shown) foldHistory(mark); // a source click that had to open its window: one step, like the drop
  }

  /** A Library dataset dropped on slot `i`: bind it to its plot window (opening one first), then assign THAT slot.
   *  The slot shows "Opening..." meanwhile; a failure is said in the status line and leaves the slot as it was. */
  const [pendingSlot, setPendingSlot] = useState<number | null>(null);
  async function assignDatasetTo(i: number, datasetId: string): Promise<void> {
    if (coveredBy.has(i)) return;
    setPendingSlot(i);
    try {
      await Promise.resolve(); // let the pending state paint before the window opens
      const s = useApp.getState();
      if (!datasetSources.some((d) => d.id === datasetId)) throw new Error("that dataset is not plottable here (gone, or a map)");
      const shown = s.plotWindows.find((w) => w.kind === "plot" && w.datasetId === datasetId);
      const mark = historyMark();
      const winId = shown?.id ?? openNewGraph(s, datasetId);
      const after = useApp.getState();
      const win = after.plotWindows.find((w) => w.id === winId);
      if (!win) throw new Error("the dataset has no plot window");
      assign(i, { kind: "window", id: win.id, name: displayedWindowTitle(win, after.datasets) });
      if (!shown) foldHistory(mark); // the slot and the window it needed are ONE step: undo takes both back
    } catch (err) {
      setStatus(`could not place that dataset: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setPendingSlot(null);
    }
  }

  /** Per-slot LIVE status (F3.2): re-checked every render against the current
   *  session state, so a source that dies (window closed, figdoc deleted, its
   *  dataset removed) while assigned is reported "missing" instead of
   *  silently keeping the stale cached name on display — see
   *  lib/figurepage.ts's `resolvePanelSource` for the fail-closed contract. */
  const sourceStatuses = useMemo<PanelSourceStatus[]>(
    () =>
      slots.map((slot) =>
        slot.source?.kind === "block"
          ? slotBlock(slot) ? ({ status: "ok", lifecycle: "frozen" } as const) : ({ status: "missing" } as const)
          : resolvePanelSource(slot.source, plotWindows, figureDocs, datasetIds, editableFigures),
      ),
    [slots, plotWindows, figureDocs, datasetIds, editableFigures],
  );

  /** One undoable edit of the draft alone (label + the field's coalescing key, null = a step each). */
  const editDraft = (label: string, key: string | null, change: (d: PageDocument) => PageDocument): void =>
    edit(label, key, (d) => ({ draft: change(d) }));
  const editOutput = (label: string, key: string | null, patch: Partial<PageDocument["output"]>): void =>
    editDraft(label, key, (d) => ({ ...d, output: { ...d.output, ...patch } }));
  const editSlots = (label: string, key: string | null, change: (s: PageSlot[]) => PageSlot[]): void =>
    edit(label, key, (_d, s) => ({ slots: change(s) }));

  function setGrid(nextRows: number, nextCols: number): void {
    const r = Math.max(1, Math.min(PAGE_MAX_GRID, Math.round(nextRows)));
    const c = Math.max(1, Math.min(PAGE_MAX_GRID, Math.round(nextCols)));
    // A resize that would drop a filled panel reflows the panels instead (lib/figurepageReflow.ts); the dimension the
    // user did not touch may grow to hold them, and when nothing can the resize is refused, never a lost panel.
    const resized = resizeGrid(slots, cols, r, c, r !== rows ? "cols" : "rows");
    if (resized.refused) {
      setStatus(`grid not changed: ${resized.refused}`, "danger");
      return;
    }
    // ONE step: the grid size and the slots it resizes change together
    edit("grid", r !== rows ? "grid-rows" : "grid-cols", (d) => ({
      draft: { ...d, rows: resized.rows, cols: resized.cols },
      slots: resized.slots,
    }));
    if (resized.note) setStatus(resized.note);
    setSelected(null);
    setGridTouched(true);
  }

  /** Auto-fit only while the grid is the untouched default of a page that was
   *  never saved: a reopened/saved layout is the user's, never reshaped. */
  function canAutoGrow(): boolean {
    return !gridTouched && !lifecycle.everSaved && fitGrid(filledCount(slots) + 1, rows, cols) !== null;
  }

  /** Style preset change re-syncs DPI to that preset's calibrated value
   *  (same convention as the figure builder); manual overrides stick after. */
  function setStyle(next: string): void {
    const presetDpi = exportDpiFor(next);
    editOutput("style", null, { stylePreset: next, ...(presetDpi !== undefined ? { dpi: presetDpi } : {}) });
  }

  const setFmt = (next: string): void => editOutput("format", null, { format: next });
  const setDpi = (next: number): void => editOutput("DPI", "dpi", { dpi: next });

  /** P3.3 page-wide print-safe output. Turning it OFF deletes the key rather
   *  than writing `greyscale: false`, keeping the single canonical shape the
   *  sanitizer produces (PageOutputSettings.greyscale's own doc) — so a page
   *  toggled on and then off again is identical to one that never had it and
   *  does NOT read as dirty. */
  function setGreyscale(next: boolean): void {
    editDraft("greyscale", null, (d) => {
      const output = { ...d.output };
      if (next) output.greyscale = true;
      else delete output.greyscale;
      return { ...d, output };
    });
  }

  const setLabelFormat = (next: PageLabelFormat): void => editOutput("panel label format", null, { labelFormat: next });
  const setLabelPos = (next: PageLabelPosition): void => editOutput("panel label position", null, { labelPos: next });

  /** F3.5: one patch setter for every layout field (gap/link/align/resize
   *  mode) rather than six near-identical setters — keeps this hook's own
   *  growth minimal (it sits near its size habit; see the module header).
   *  A typed gap folds into one step per field; a checkbox or a select is a step each. */
  function setLayout(patch: Partial<PageLayoutSettings>): void {
    const fields = Object.keys(patch);
    const typed = fields.length === 1 && (fields[0] === "rowGap" || fields[0] === "colGap");
    editDraft(`layout ${fields.join(", ")}`, typed ? `layout-${fields[0]}` : null, (d) => ({ ...d, layout: { ...sanitizeLayout(d.layout), ...patch } }));
  }

  function assign(i: number, source: PanelSource): void {
    editSlots("assign panel", null, (s) => assignSlot(s, i, source));
    setSelected(i);
  }

  /** F3.5 manual rearrangement: swap the panel (source + label/title
   *  caption, as one unit — see lib/figurepage.ts's `moveSlot` doc for why)
   *  at `i` with whatever occupies `j`, then follow selection to its new
   *  position. Used by both SlotGrid's drag-a-filled-tile handler and its
   *  Shift+Arrow keyboard equivalent. */
  function moveSlot(i: number, j: number): void {
    if (coveredBy.has(j)) return; // under a neighbour's span
    editSlots("move panel", null, (s) => swapSlots(s, i, j));
    setSelected(j);
  }

  /** Click a source: fill the selected slot if empty, else the first empty
   *  one; with none free, grow the auto grid (UX9-G), else replace the
   *  selected slot. A source already on the page is only SELECTED: moving it
   *  would vacate the panel it is in (the plot in front opens as panel 1). */
  function assignToNext(source: PanelSource): void {
    // Judge the page as it is NOW (the store), not as this render saw it: two clicks that land before a re-render would
    // both see the same free slot, and the second would overwrite the first.
    const now = readPageSession()?.slots ?? slots;
    const picked = pickedNow.current;
    const covered = coveredSlots(now, rows, cols);
    const free = (s: PageSlot, j: number) => s.source === null && !covered.has(j);
    const at = now.findIndex((s) => s.source?.kind === source.kind && s.source.id === source.id);
    if (at >= 0) {
      setSelected(at);
      return;
    }
    let target =
      picked !== null && now[picked] && free(now[picked], picked)
        ? picked
        : now.findIndex((s, j) => free(s, j));
    if (target < 0 && canAutoGrow()) {
      const [r, c] = fitGrid(filledCount(now) + 1, rows, cols) as [number, number];
      const grown = resizeSlots(now, cols, r, c);
      target = grown.findIndex((s) => s.source === null);
      edit("add panel", null, (d) => ({ draft: { ...d, rows: r, cols: c }, slots: assignSlot(grown, target, source) }));
      setSelected(target);
      return;
    }
    if (target < 0) target = picked ?? -1;
    if (target < 0) return;
    assign(target, source);
  }

  const clear = (i: number): void => editSlots("clear panel", null, (s) => clearSlot(s, i));
  const setSlotLabel = (i: number, label: string | null): void => editSlots("panel label", `label-${i}`, (s) => patchSlot(s, i, { label }));
  const setSlotTitle = (i: number, title: string | null): void => editSlots("panel title", `title-${i}`, (s) => patchSlot(s, i, { title }));
  const setName = (next: string): void => editDraft("page name", "name", (d) => ({ ...d, name: next }));
  const panelActions = usePanelActions(slots, figureDocs, datasetIds, assign, setStatus);

  return {
    rows,
    cols,
    setGrid,
    slots,
    labels,
    sourceStatuses,
    selected,
    setSelected,
    assign,
    assignToNext,
    datasetSources,
    assignDataset,
    assignDatasetTo,
    pendingSlot,
    addPlotAgain,
    canAddPlotAgain: againSource !== null,
    moveSlot,
    clear,
    setSlotLabel,
    setSlotTitle,
    blocks,
    ...panelActions,
    ...placement,
    labelFormat,
    setLabelFormat,
    labelPos,
    setLabelPos,
    style,
    setStyle,
    fmt,
    setFmt,
    dpi,
    setDpi,
    greyscale,
    setGreyscale,
    layout,
    setLayout,
    windowSources,
    docSources,
    figureSources,
    pageDocument: lifecycle.pageDocument,
    name: draft.name,
    setName,
    everSaved: lifecycle.everSaved,
    dirty: lifecycle.dirty,
    unresolvedSlots: lifecycle.unresolvedSlots,
    save: lifecycle.save,
    saveAs: lifecycle.saveAs,
    requestClose: lifecycle.requestClose,
    preview: pv.preview,
    error: pv.error,
    linkNote: pv.linkNote,
    renderNotes: pv.renderNotes,
    busy: pv.busy,
    buildSpec: pv.buildSpec,
    statSlots,
    exportNow: pv.exportNow,
    copyNow: pv.copyNow,
  };
}
