// Window-slice helpers shared across the store (ids/z-order, focus handoff,
// rebind patches, the main-window factory), moved verbatim out of
// store/windows.ts (store-size ratchet) and re-exported from there, so no
// importer changed. Only TYPE imports cross back into useApp (no runtime cycle).

import { captureTechniqueView } from "../lib/techniqueViewMemory";
import { dedupeWindowTitle, displayedWindowTitle, hydrateView, snapshotView, type PlotView, type PlotWindow, type WinState, type WindowGeometry } from "../lib/plotview";
import { cascadeLayout, reboundWindowTitle, tileLayout, unmountedCanvasBounds } from "../lib/plotWindows";
import { tileWithPages } from "../lib/tilePages";
import { nextStageTab, plotIntentStageTab, type StageTab } from "../lib/stagetab";
import { arrangementsNow } from "./windowArrangementsLazy";
import { workbookDisclosurePatch } from "./libraryPanel";
import { QFIT_RESULT_RESET } from "./qfitResultReset";
import { toast } from "./toasts";
import type { AppState } from "./useApp";
import { plotWindowDatasetId, syncPlotWindow } from "./windowDocuments";
import { datasetViewDefaults, mainWindow as createMainWindow, openNewGraph } from "./windowDefaults";
import { windowHasUserEdits } from "./windowUserEdits";
import { onWorkspaceReplace } from "./workspaceReplace";
// Window ids get their own sequence (dataset/folder/report ids keep useApp's)
// — the `win-` prefix + timestamp keeps them collision-free across both.
let _winSeq = 0;
export const nextWindowId = (): string => `win-${Date.now().toString(36)}-${++_winSeq}`;

/** The highest z among a window list (0 if empty) — z-order helper shared by
 *  every action that raises a window (focus/raise/create/duplicate). */
export const maxZ = (windows: readonly PlotWindow[]): number =>
  windows.reduce((m, w) => Math.max(m, w.z), 0);
/** `raiseWindow`'s patch: `id` to the top, or nothing when it already is the only window there
 *  (a focused plot raises itself on every click, which must not churn the store). */
export function raisePatch(windows: readonly PlotWindow[], id: string): Partial<AppState> {
  const z = windows.find((w) => w.id === id)?.z;
  if (z === undefined || windows.every((w) => w.id === id || w.z < z)) return {};
  return { plotWindows: windows.map((w) => (w.id === id ? { ...w, z: maxZ(windows) + 1 } : w)) };
}
/** `dedupeWindowTitle(base, ...)` against every window's CURRENTLY DISPLAYED title (item 10). */
export function dedupeAgainstDisplayed(s: AppState, base: string): string {
  return dedupeWindowTitle(base, s.plotWindows.map((w) => displayedWindowTitle(w, s.datasets)));
}
/** Tile/Cascade's shared body (item 6): place every VISIBLE window into
 *  `geoms` in z-order, un-maximizing it; minimized windows pass through. */
export function _relayoutVisible(s: AppState, geoms: readonly WindowGeometry[]): Partial<AppState> {
  let i = 0;
  return {
    plotWindows: s.plotWindows.map((w) => {
      if (w.winState === "minimized") return w;
      const placed = { ...w, winState: "normal" as WinState, geometry: geoms[i], z: i + 1 };
      i++;
      return placed;
    }),
  };
}
/** Tile/Cascade's patch, or null when there is nothing to arrange: no
 *  visible window (or fewer than 2 for Cascade — nothing to stagger), or a
 *  layout identical to the current one (the windows are already arranged).
 *  A null means the action records no undo step (review finding: an empty
 *  Tile/Cascade left a no-op entry on the undo stack). */
export function arrangedWindowsPatch(s: AppState, kind: "tile" | "cascade"): Partial<AppState> | null {
  const visible = s.plotWindows.filter((w) => w.winState !== "minimized");
  if (visible.length < (kind === "tile" ? 1 : 2)) return null;
  const bounds = s.plotCanvasBounds ?? unmountedCanvasBounds();
  const even = kind === "tile" ? tileLayout(visible.length, bounds) : cascadeLayout(visible.length);
  // a window showing a spatial page is given room (lib/tilePages.ts); the even grid otherwise
  const showsPage = (w: PlotWindow): boolean => (w.id === s.focusedWindowId ? s.composition?.kind === "spatial" : Boolean(s.windowArrangements[w.id]));
  const geoms = (kind === "tile" && tileWithPages(bounds, visible.map(showsPage), even)) || even;
  const patch = _relayoutVisible(s, geoms);
  const next = patch.plotWindows ?? s.plotWindows;
  const same = next.every((w, i) => {
    const was = s.plotWindows[i];
    return w.winState === was.winState && w.z === was.z && JSON.stringify(w.geometry) === JSON.stringify(was.geometry);
  });
  return same ? null : patch;
}
/** Shared "make `id` the live focus" tail for closeWindow/focusWindow/
 *  minimizeWindow/restoreWindow: hydrate `view` onto the singleton fields
 *  and clear transient tool state (item 4), over the caller's `extra`. */
export function _focusHandoff(
  extra: Partial<AppState>, id: string, datasetId: string | null, view: PlotView, s: AppState,
  overlaySeed: Partial<AppState> = {}, // the target document's saved overlays (store/windowOverlays)
): Partial<AppState> {
  // Each window keeps its own spatial page across the switch (lib/windowArrangement.ts).
  const page = arrangementsNow()?.handoffArrangements(
    s.windowArrangements, extra.plotWindows ?? s.plotWindows,
    { id: s.focusedWindowId, datasetId: s.activeId, composition: s.composition }, { id, datasetId },
  );
  return {
    ...extra,
    ...stageTabHandoff(s, id, datasetId, extra.plotWindows ?? s.plotWindows),
    focusedWindowId: id,
    activeId: datasetId,
    selectedIds: datasetId ? [datasetId] : [],
    // L0.25 (audit fix): focus onto a BOUND dataset is an activation and
    // clears the tree selection; an unbound window leaves it (import target).
    ...(datasetId ? { librarySelection: null } : {}),
    ...hydrateView(view),
    ...focusTransientReset(),
    ...page,
    ...overlaySeed,
  };
}
/** The Plot / Map / Worksheet tab each plot window was last shown on, and the
 *  dataset it was showing then. `stageTab` is one global field; this lets a
 *  focus switch bring a window back as it was left (soak test: a 2-D map
 *  window came back as a 1-D scatter after a visit to another window).
 *  Transient UI, like `stageTab` itself: never saved or undone, forgotten
 *  when the workspace is replaced and when its window closes. */
const windowStageTabs = new Map<string, { tab: StageTab; datasetId: string | null }>();
/** Set by `setStageTab` for the rest of the current tick (`noteCallerStageTab`). */
let callerTab = false;

/** Forget every remembered tab (a replaced workspace; tests). */
export function resetWindowStageTabs(): void {
  windowStageTabs.clear();
  callerTab = false;
}
onWorkspaceReplace(resetWindowStageTabs);

/** `closeWindow`: a closed window's tab goes with it. */
export function forgetWindowStageTab(id: string): void {
  windowStageTabs.delete(id);
}

/** `setStageTab` calls this: a caller that sets the tab and then focuses a
 *  window in the same tick keeps ITS tab — the focus handoff does not
 *  override a choice made for it a moment earlier (review T3). A user's tab
 *  click and a later window click are separate events, so they never meet. */
export function noteCallerStageTab(): void {
  if (callerTab) return;
  callerTab = true;
  queueMicrotask(() => {
    callerTab = false;
  });
}

/** The `stageTab` patch for a focus handoff from `s.focusedWindowId` to `id`
 *  (`windows`: the window list after the handoff — a window closing as it
 *  hands focus on is not remembered). The Technique/Analysis
 *  views are not per window and stay put. A window gets its remembered tab
 *  back while it still shows the same dataset (review T1: a rebind or drop
 *  makes the old data's tab meaningless); otherwise its dataset's default
 *  (`nextStageTab`: Map for a 2-D map, else Plot, Worksheet kept). */
function stageTabHandoff(s: AppState, id: string, datasetId: string | null, windows: readonly PlotWindow[]): Partial<AppState> {
  if (s.stageTab === "technique" || s.stageTab === "analysis") return {};
  if (callerTab) return {};
  const out = s.focusedWindowId;
  if (out && windows.some((w) => w.id === out)) windowStageTabs.set(out, { tab: s.stageTab, datasetId: s.activeId });
  const kept = windowStageTabs.get(id);
  const ds = s.datasets.find((d) => d.id === datasetId);
  return { stageTab: kept && kept.datasetId === datasetId ? kept.tab : ds ? nextStageTab(ds, s.stageTab) : s.stageTab };
}

/** A brand-new sole main window — the ≥1-window invariant's default: one
 *  MAXIMIZED window bound to `datasetId`, with a fresh view (MULTI_PLOT_PLAN
 *  decision #6 — pixel-identical to today's single-plot Stage). Used at store
 *  init and whenever `loadWorkspace` resets the whole view (a fresh workspace
 *  has no windows to restore yet — item 7 wires `.dwk` persistence). */
export const mainWindow = (datasetId: string | null): PlotWindow =>
  createMainWindow(datasetId, nextWindowId());

/** Transient tool/gadget/overlay singleton state cleared on any FOCUS switch
 *  (an explicit `focusWindow`, or the refocus `closeWindow` does when it
 *  drops the currently-focused window) — MULTI_PLOT_PLAN item 4: "switching
 *  focus clears transient tool state exactly as switching datasets does
 *  today". Deliberately the SAME field list `setActive` clears (not more) —
 *  `fitOverlay`/`peakOverlay`/`baselineOverlay`/`derivOverlay` are NOT here
 *  because `setActive` doesn't clear them either (they carry their own
 *  `datasetId` and self-filter in `composeDisplayPayload`). */
export function focusTransientReset(): Partial<AppState> {
  return {
    composition: null,
    rsmPeaks: null,
    ...analysisResultReset(),
  };
}

/** The on-plot analysis results tied to the data on screen (integral, FWHM,
 *  quick fit, gadget readouts): `focusTransientReset` clears them with the
 *  arrangement, and `addDataset` clears exactly these on an import. One list,
 *  so the two can never drift (it was written out twice). */
export function analysisResultReset(): Partial<AppState> {
  return {
    integral: null,
    fwhmResult: null,
    qfitRoi: null,
    ...QFIT_RESULT_RESET,
    qfitBusy: false,
    qfitError: null,
    gadgetBusy: false,
    gadgetError: null,
    gadgetIntegrateResult: null,
    gadgetStatsResult: null,
    gadgetDerivResult: null,
    gadgetFftPreview: null,
    gadgetCursors: null,
    gadgetCursorResult: null,
    gadgetMeasure: null,
    gadgetCurveB: null,
  };
}

/** The dataset-derived "smart defaults" a rebind resets a view to — the ONE
 *  derivation shared by `setActive` (via `focusedRebindPatch`), `addDataset`,
 *  and `rebindWindow`'s background-window path (item 14), so a window
 *  rebound by drop carries exactly the view a Library click would produce.
 *  Channel-keyed state (keys/styles/labels/order/hidden) resets because it
 *  indexes the OLD dataset's columns; axis limits reset to autoscale; errKeys/
 *  hiddenChannels seed from the dataset (Origin Y-error designations + parser
 *  hints — see lib/errorbars); with `outgoing`, data-tied marks, tick
 *  formats, the plot/legend titles and the Statistics mode too (figures audit
 *  B1/#9). Window style (grid, legend, template, …) is absent —
 *  same as `setActive` has always behaved, EXCEPT axis scale (item 2):
 *  `prevDs` gates the technique-defaults table to a genuine technique change
 *  (`lib/techniqueDefaults.isTechniqueChange`), so log axes still survive a
 *  same-technique switch; an omitted `prevDs` (import/split/reimport) always
 *  counts as a change — there's no prior view worth preserving. */
export { datasetViewDefaults } from "./windowDefaults";

/** The full state patch for rebinding the FOCUSED window to dataset `id` —
 *  `setActive`'s entire body, hoisted so `rebindWindow`'s focused-target path
 *  (item 14) applies the IDENTICAL semantics without the pin pre-step (an
 *  explicit drop beats the passive pin). See `setActive`'s own doc for the
 *  per-field reasoning that used to live inline here. */
export function focusedRebindPatch(s: AppState, id: string): Partial<AppState> {
  const ds = s.datasets.find((d) => d.id === id);
  // Item 5: capture the OUTGOING view into its technique's memory slot
  // before computing the incoming patch (unused on the no-op path below).
  const prevDs = s.datasets.find((d) => d.id === s.activeId);
  const memory = captureTechniqueView(prevDs, s, s.techniqueViewMemory);
  const viewPatch = s.activeId === id ? {} : datasetViewDefaults(ds, prevDs, memory, { outgoing: s, win: s.focusedWindowId });
  const nextView = { ...snapshotView(s), ...viewPatch };
  // Figures audit B1: a default title follows the new dataset (never a stale
  // "xyz_idx.csv" over decay2); a title the user typed is kept.
  const focused = s.plotWindows.find((w) => w.id === s.focusedWindowId);
  const title = focused && s.activeId !== id ? reboundWindowTitle(s.plotWindows, s.datasets, focused, ds?.name, s.originFigures) : undefined;
  return {
    activeId: id,
    ...workbookDisclosurePatch(s, ds), // PR C: activation discloses the sheet's workbook
    // A full plot-intent activation always drops any worksheet-only override
    // (item 15) — the plot it now shows IS `id`, so the Worksheet tab's
    // `worksheetId ?? activeId` fallback already tracks it; a stale override
    // would otherwise strand the worksheet on the PREVIOUS browse target.
    worksheetId: null,
    selectedIds: [id], librarySelection: null, // L0.25: setActive exits folder/workbook selection too
    // MULTI_PLOT_PLAN item 4: scoped to the FOCUSED window — it rebinds that
    // window's dataset (unfocused windows keep whatever they're pinned to,
    // decision #4).
    plotWindows: s.plotWindows.map((w) =>
      w.id === s.focusedWindowId
        ? syncPlotWindow(w, nextView, { title, datasetId: id, errors: ds?.errorRoles, resetErrors: true, resetAxisBreaks: s.activeId !== id }) // resetAxisBreaks (review F4, windowDocuments.ts): same genuine-switch test `viewPatch` uses
        : w,
    ),
    // setActive IS the plot-intent primitive (item 15's DatasetRow "Plot
    // (make active)", every applyOriginFigure branch, a plain Library click
    // on a non-Origin dataset, …) — unlike a fresh import/workspace restore,
    // it always means "show me the plot", so it uses `plotIntentStageTab`
    // (never sticks on a stale Worksheet tab; owner-routing item 1).
    stageTab: ds ? plotIntentStageTab(ds) : s.stageTab,
    ...(s.activeId === id ? {} : { ...viewPatch, techniqueViewMemory: memory }), // #12 slice 4b + item 5: a GENUINE dataset switch resets channel-keyed defaults (or applies technique memory) AND commits the capture above; re-activating the id that's ALREADY active (facetByColumn/breakAtGaps's trailing setActive) must not clobber a selection the caller just made — exportParity2.test.ts 8b
    // A plain click on a different dataset always drops a prior spatial
    // multi-panel arrangement (decode-plan #36) — it was built for a specific
    // figure's layers, not whatever is now active. Same for facet/x-break
    // panels (gap #21 residual) and the rest of the transient tool state —
    // the exact list `focusWindow` clears on a focus switch.
    ...focusTransientReset(),
  };
}

/** Item 14's pin opt-out, shared by `setActive` and `addDataset` (the two
 *  PASSIVE rebind entry points): when the FOCUSED window is pinned, hand
 *  focus to the top-z unpinned VISIBLE plot window first — the caller's
 *  normal focused-window rebind then lands there. With no candidate (every
 *  other window pinned/minimized, or none), create + focus a fresh window
 *  (cascade placement) bound to `datasetId` instead. `titleBase` covers the
 *  import case, where the dataset isn't in the store yet so `createWindow`
 *  couldn't compute its name-derived default title (still deduped here, item
 *  10). A no-op when the focused window isn't protected. With
 *  `protectEdits` (figures audit B1: `addDataset` and `activateFromLibrary`)
 *  a window carrying user edits (`windowHasUserEdits`) is protected too, and
 *  never chosen as the candidate either. `rebindWindow` (the EXPLICIT
 *  gesture) deliberately never calls this. */
export function retargetPassiveRebind(
  s: AppState,
  datasetId: string,
  titleBase?: string,
  options: { protectEdits?: boolean } = {},
): void {
  const focused = s.plotWindows.find((w) => w.id === s.focusedWindowId);
  if (!focused) return;
  // Figures audit B1: with `protectEdits` (an import, a Library open) a
  // window the user has styled is protected exactly like a pinned one —
  // unless it already shows `datasetId`, where nothing would be rebound.
  const protect = (w: PlotWindow): boolean =>
    w.pinned || (options.protectEdits === true && plotWindowDatasetId(w) !== datasetId && windowHasUserEdits(s, w));
  if (!protect(focused)) return;
  // Only plot windows are retarget candidates — future window kinds (item
  // 17's worksheets/maps, item 11's snapshots) never absorb a plot intent.
  const candidates = s.plotWindows.filter(
    (w) => w.kind === "plot" && w.id !== focused.id && !protect(w) && w.winState !== "minimized",
  );
  if (candidates.length > 0) {
    // The window is about to be REBOUND, so its remembered stage tab (which
    // was for its old data) does not apply: the caller's tab rule decides.
    const tab = s.stageTab;
    s.focusWindow(candidates.reduce((a, b) => (b.z > a.z ? b : a)).id);
    s.setStageTab(tab);
    return;
  }
  const title = titleBase !== undefined ? dedupeAgainstDisplayed(s, titleBase) : undefined;
  // A NEW graph (the default template, when set) under the dataset's own
  // defaults (error columns, technique axes). The caller's rebind is then a
  // re-activation of the same id, which by design leaves the view alone. An
  // import's dataset is not in the store yet; `addDataset` binds it itself.
  s.focusWindow(openNewGraph(s, datasetId, title));
  // Say why a window appeared (live check): the styled graph was kept.
  if (!focused.pinned) toast(`"${displayedWindowTitle(focused, s.datasets)}" keeps its styling — opened in a new window`, "info");
}

/** Figures leftover f (Origin: double-clicking a Project Explorer item that
 *  is already open brings ITS window forward): when `datasetId` is shown in
 *  a plot window OTHER than the focused one -- and the focused one does not
 *  show it too -- focus that window (the top-z one, restored if minimized)
 *  and return true. The caller's activation is then a re-activation of the
 *  same id, which leaves every view alone; nothing is rebound. False when no
 *  other window shows it (the normal open path applies). */
export function focusWindowShowing(s: AppState, datasetId: string): boolean {
  const focused = s.plotWindows.find((w) => w.id === s.focusedWindowId);
  if (focused && plotWindowDatasetId(focused) === datasetId) return false;
  const showing = s.plotWindows.filter((w) => w.kind === "plot" && w.id !== s.focusedWindowId && plotWindowDatasetId(w) === datasetId);
  if (showing.length === 0) return false;
  const target = showing.reduce((a, b) => (b.z > a.z ? b : a));
  if (target.winState === "minimized") s.restoreWindow(target.id);
  s.focusWindow(target.id);
  return true;
}
