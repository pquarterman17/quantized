// The persisted plot-window list sanitizer, moved verbatim out of lib/plotWindows.ts (bundle diet
// slice 40): only the workspace restore calls it, and that runs from a lazy chunk, so the sanitizer
// and the snapshot / panel sanitizers it pulls in ship with it. Importers name this module directly.
import { sanitizePanelDatasetIds, sanitizePanelLayout } from "./panelWindowModel";
import { sanitizePanelViews } from "./panelViewsSanitize";
import { sanitizeFrozenBundle } from "./plotsnapshotSanitize";
import { sanitizeCellChannels } from "./panelChannelCells";
import { DEFAULT_HEIGHT, DEFAULT_WIDTH, MAX_LINK_GROUP } from "./plotWindows";
import { num, sanitizePlotView, strOrDefault, type PlotBg, type PlotWindow, type WindowKind, type WinState } from "./plotview";

/** A panel window's stored cell views, when it holds any (each is validated where it is read, lib/panelViews.ownPanelView). */
const cellViewsOf = (v: unknown): { cellViews?: import("./panelViews").PanelViews } => {
  const views = sanitizePanelViews(v);
  return views ? { cellViews: views } : {};
};

const cellChannelsOf = (v: unknown): { cellChannels?: Record<string, number> } => {
  const held = sanitizeCellChannels(v);
  return held ? { cellChannels: held } : {};
};

/** A saved link group, or null: only groups 1..MAX_LINK_GROUP exist. */
const validLinkGroup = (g: unknown): number | null =>
  typeof g === "number" && Number.isInteger(g) && g >= 1 && g <= MAX_LINK_GROUP ? g : null;

const WIN_STATES: readonly WinState[] = ["normal", "minimized", "maximized"];
const PLOT_BGS: readonly PlotBg[] = ["theme", "light", "dark"];
const WINDOW_KINDS: readonly WindowKind[] = ["plot", "snapshot", "worksheet", "map", "panel"];

// LIBRARY_WORKBOOK_UX_PLAN PR E2 ("oversized window coordinates") — how far
// off the right/bottom edge a restored window's position may sail before
// its top-left becomes permanently unreachable (a workspace saved on a big
// monitor must not restore a window the user can never grab back on a
// smaller one; applies to every winState, see sanitizePlotWindows's doc).
// Mirrors lib/toolwindow.ts's clampToolWindowPos margin discipline, but
// clamps the UPPER bound only: this function's own pre-existing "clamps
// non-finite/negative geometry to sane defaults" test pins that a negative
// x/y is left alone (already a valid on-screen position — partially off the
// left/top edge, same as any live drag can stop short of); this only guards
// the direction restoring onto a smaller viewport can actually overflow
// toward.
const RESTORE_POSITION_MARGIN = 40;

function clampRestoreAxis(pos: number, viewport: number): number {
  if (!Number.isFinite(viewport) || viewport <= RESTORE_POSITION_MARGIN) return pos;
  return Math.min(pos, viewport - RESTORE_POSITION_MARGIN);
}

/** Validate persisted plot windows (drop malformed entries; clamp dead
 *  dataset refs to null — never drop the window itself, see decision #4;
 *  clamp geometry to finite, non-negative numbers). `viewport` (PR E2)
 *  additionally clamps every window's restored x/y so its top-left stays
 *  reachable — INCLUDING a maximized/minimized one: its stored geometry is
 *  the "restore to normal" target `restoreWindow`/`toggleMaximizeWindow`
 *  (store/windows.ts) apply verbatim on un-maximize/un-minimize, so leaving
 *  it unclamped would just recreate an unreachable window one click later.
 *  Width/height keep their existing finite-only clamp. Defaults to the real
 *  browser window, like lib/toolwindow.ts's `sanitizeToolWindowLayout`, so
 *  callers only override it in tests. Never throws. */
export function sanitizePlotWindows(
  v: unknown,
  dsIds: ReadonlySet<string>,
  viewport: { width: number; height: number } = {
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 800,
  },
): PlotWindow[] {
  if (!Array.isArray(v)) return [];
  const out: PlotWindow[] = [];
  for (const e of v) {
    if (typeof e !== "object" || e === null) continue;
    const o = e as Record<string, unknown>;
    if (typeof o.id !== "string" || !WINDOW_KINDS.includes(o.kind as WindowKind)) continue;
    const kind = o.kind as WindowKind;
    // A snapshot window (item 11) IS its at-rest frozen bundle — with nothing
    // live to fall back to, a malformed bundle drops the whole entry (still
    // never throws; the per-field-fallback discipline applies inside). The
    // item-17 worksheet/map kinds carry no bundle — they're LIVE documents,
    // so the ordinary datasetId clamp below is all they need.
    const snapshot = kind === "snapshot" ? sanitizeFrozenBundle(o.snapshot) : null;
    if (kind === "snapshot" && !snapshot) continue;
    // Item 19 v1: a panel window carries its dataset ids + layout in the
    // `panel` field, not a single `datasetId` (see PlotWindow.panel's doc).
    // A stale/removed dataset id simply drops out of the list (never nulls
    // the whole window — same "never force-close" spirit as decision #4);
    // an empty resulting list still loads (the empty-panel placeholder).
    const rawPanel =
      kind === "panel" && typeof o.panel === "object" && o.panel !== null
        ? (o.panel as Record<string, unknown>)
        : null;
    const panel =
      kind === "panel"
        ? { datasetIds: sanitizePanelDatasetIds(rawPanel?.datasetIds, dsIds), layout: sanitizePanelLayout(rawPanel?.layout), ...cellViewsOf(rawPanel?.cellViews), ...cellChannelsOf(rawPanel?.cellChannels), ...(rawPanel?.legend === "first" || rawPanel?.legend === "all" ? { legend: rawPanel.legend as "first" | "all" } : {}) }
        : null;
    const g = (typeof o.geometry === "object" && o.geometry !== null ? o.geometry : {}) as Record<
      string,
      unknown
    >;
    const datasetId = typeof o.datasetId === "string" && dsIds.has(o.datasetId) ? o.datasetId : null;
    const winState = WIN_STATES.includes(o.winState as WinState) ? (o.winState as WinState) : "normal";
    // PR E2: clamp every winState's stored x/y — see this function's doc.
    const x = clampRestoreAxis(num(g.x, 0), viewport.width);
    const y = clampRestoreAxis(num(g.y, 0), viewport.height);
    out.push({
      id: o.id,
      kind,
      title: strOrDefault(o.title, ""),
      // Snapshot ("frozen means frozen") and panel (its binding is the
      // `panel.datasetIds` LIST, not a single id) windows are never
      // dataset-bound via this field.
      datasetId: kind === "snapshot" || kind === "panel" ? null : datasetId,
      geometry: {
        x,
        y,
        w: Math.max(1, num(g.w, DEFAULT_WIDTH)),
        h: Math.max(1, num(g.h, DEFAULT_HEIGHT)),
      },
      z: num(o.z, 0),
      winState,
      view: sanitizePlotView(o.view),
      bg: PLOT_BGS.includes(o.bg as PlotBg) ? (o.bg as PlotBg) : "theme",
      // Only plot windows can sync, and only groups 1..MAX_LINK_GROUP exist —
      // a hand-edited .dwk can't smuggle in a ⧟7 badge or a "linked" snapshot.
      linkGroup: kind === "plot" ? validLinkGroup(o.linkGroup) : null,
      ...(kind === "plot" && validLinkGroup(o.linkYGroup) !== null ? { linkYGroup: validLinkGroup(o.linkYGroup) } : {}),
      pinned: o.pinned === true, // a boolean, else false (the plain-boolean view fields: plotviewSanitize.boolViewFields)
      ...(snapshot ? { snapshot } : {}),
      ...(panel ? { panel } : {}),
      ...(kind === "map" && typeof o.pageId === "string" && { pageId: o.pageId }),
    });
  }
  return out;
}
