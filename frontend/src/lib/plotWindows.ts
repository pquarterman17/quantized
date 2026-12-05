// Plot-window helpers moved verbatim out of lib/plotview.ts (module-size
// ratchet): MDI placement, tile/cascade, focus cycling, default titles, the
// bg/link-group cycles (all re-exported from lib/plotview.ts, so no importer
// changed) and the persisted plot-window list sanitizer (`.dwk` / autosave
// restore, now in lib/plotWindowsSanitize.ts). Pure — the record TYPES stay in lib/plotview.ts.

import { figureLabel, type OriginFigureEntry } from "./originFigures";
import { snapshotView, type PlotBg, type PlotView, type PlotWindow, type WindowGeometry } from "./plotview";

const PLOT_BG_CYCLE: readonly PlotBg[] = ["theme", "light", "dark"];

/** The next background mode in the title-bar toggle's cycle
 *  (theme -> light -> dark -> theme -> ...). Pure; used by both the
 *  per-window toggle button (`PlotWindowFrame`) and the "Window Background"
 *  command (`useWindowCommands`). */

export function nextPlotBg(current: PlotBg): PlotBg {
  return PLOT_BG_CYCLE[(PLOT_BG_CYCLE.indexOf(current) + 1) % PLOT_BG_CYCLE.length];
}

/** The highest cross-window link group (item 13) — three groups is the
 *  Origin-ish sweet spot: enough for two or three simultaneous comparisons,
 *  few enough that a single toggle button can cycle through all of them. */
export const MAX_LINK_GROUP = 3;

/** The next link group in the title-bar toggle's cycle
 *  (null -> 1 -> 2 -> 3 -> null -> ...) — item 13's `nextPlotBg` analogue.
 *  Pure; used by both the per-window ⧟ button (`PlotWindowFrame`) and the
 *  "Link Window Group" command (`useWindowCommands`). */
export function nextLinkGroup(current: number | null): number | null {
  if (current === null) return 1;
  return current >= MAX_LINK_GROUP ? null : current + 1;
}

export const DEFAULT_WIDTH = 480;
export const DEFAULT_HEIGHT = 360;
const CASCADE_ORIGIN = 40;
const CASCADE_STEP = 24;

/** A cascade-offset geometry for the `index`-th new "normal" window (0-based) —
 *  Origin/typical-MDI "new window" placement so successive windows don't stack
 *  exactly on top of one another. Pure; item 6 builds real tile/cascade
 *  commands on top of this. */
export function cascadeGeometry(index: number): WindowGeometry {
  const n = Math.max(0, index);
  return {
    x: CASCADE_ORIGIN + n * CASCADE_STEP,
    y: CASCADE_ORIGIN + n * CASCADE_STEP,
    w: DEFAULT_WIDTH,
    h: DEFAULT_HEIGHT,
  };
}

/** Geometry for a window created by DROPPING a dataset onto empty canvas
 *  (item 14): a default-sized window whose top-left lands at the drop point,
 *  clamped so the whole frame stays inside `bounds` (a drop near the right/
 *  bottom edge slides back on-canvas rather than spawning half off-screen;
 *  a canvas smaller than the default size degrades to 0,0). Pure — the
 *  store's `createWindowAt` applies it against the live canvas bounds. */
export function dropGeometry(
  x: number,
  y: number,
  bounds: { width: number; height: number },
): WindowGeometry {
  return {
    x: Math.min(Math.max(0, x), Math.max(0, bounds.width - DEFAULT_WIDTH)),
    y: Math.min(Math.max(0, y), Math.max(0, bounds.height - DEFAULT_HEIGHT)),
    w: DEFAULT_WIDTH,
    h: DEFAULT_HEIGHT,
  };
}

/** Stage bounds to arrange windows in while the Plot tab has reported none
 *  (empty state, or another tab showing): the viewport less the Library and
 *  Inspector columns (~280 px each) and the title/menu/status chrome, capped at
 *  the old fixed 1200x800 so a wide screen is unchanged. A fixed 1200 wide
 *  tiled two windows off the right edge of a 1024 px viewport (UX audit 10).
 *  The 560/200 chrome allowances are estimates, provisional, owner to confirm. */
export function unmountedCanvasBounds(): { width: number; height: number } {
  const vw = typeof window === "undefined" ? 1200 + 560 : window.innerWidth;
  const vh = typeof window === "undefined" ? 800 + 200 : window.innerHeight;
  return {
    width: Math.min(1200, Math.max(2 * NEW_WINDOW_MIN_W, vw - 560)),
    height: Math.min(800, Math.max(2 * NEW_WINDOW_MIN_H, vh - 200)),
  };
}

/** The smallest a NEW window shrinks to on a tiny stage (tileLayout's cell floor). */
export const NEW_WINDOW_MIN_W = 200;
export const NEW_WINDOW_MIN_H = 140;

/** Fit a NEW window's placement (cascade spot + default size) to the live
 *  stage `bounds` (round-4 chrome audit: at 1000x700 a default window opened
 *  partly clipped by the stage). A frame larger than the stage shrinks to it
 *  (never below the minimum above); the position then slides back so the
 *  whole frame is inside. Null bounds (Plot tab never mounted) leave `g` as
 *  is. Creation-time only — saved/existing geometry is never refitted. */
export function fitNewWindowGeometry(
  g: WindowGeometry,
  bounds: { width: number; height: number } | null,
): WindowGeometry {
  if (!bounds) return g;
  const w = Math.min(g.w, Math.max(NEW_WINDOW_MIN_W, bounds.width));
  const h = Math.min(g.h, Math.max(NEW_WINDOW_MIN_H, bounds.height));
  return { x: Math.max(0, Math.min(g.x, bounds.width - w)), y: Math.max(0, Math.min(g.y, bounds.height - h)), w, h };
}

/** A new window's geometry from store state: the next cascade spot at size
 *  `w` x `h`, fitted to the live stage (`fitNewWindowGeometry`). */
export function newWindowGeometry(
  s: { plotWindows: readonly unknown[]; plotCanvasBounds: { width: number; height: number } | null },
  w = DEFAULT_WIDTH,
  h = DEFAULT_HEIGHT,
): WindowGeometry {
  return fitNewWindowGeometry({ ...cascadeGeometry(s.plotWindows.length), w, h }, s.plotCanvasBounds);
}

/** The next/previous window id in `ids` order, wrapping — the pure cycling
 *  step behind the "Focus Next/Previous Window" commands (item 5). v1 cycles
 *  by array (creation) order; item 6's Tier-2 Ctrl+Tab upgrade makes this
 *  z-order-aware instead. Returns null when there's nothing to cycle to
 *  (fewer than 2 windows, or `currentId` isn't among `ids`). */
export function cycleWindow(
  ids: readonly string[],
  currentId: string | null,
  direction: 1 | -1,
): string | null {
  if (ids.length < 2 || currentId === null) return null;
  const i = ids.indexOf(currentId);
  if (i < 0) return null;
  return ids[(i + direction + ids.length) % ids.length];
}

// ── Tile / Cascade / z-order-aware focus cycling (item 6) ──────────────────

const TILE_GUTTER = 6;
const TILE_MIN_W = 200;
const TILE_MIN_H = 140;

/** An even grid layout for `count` windows inside `bounds` (roughly square —
 *  cols = ceil(sqrt(count))) — the pure geometry behind the "Tile Windows"
 *  command. Fills row-major; an incomplete last row simply leaves its unused
 *  cells empty (standard grid-tile behaviour) rather than stretching cells to
 *  fill the gap. Cell size is floored at a sane minimum so a large `count`
 *  against a small `bounds` degrades to overlapping-but-usable cells instead
 *  of collapsing to zero. */
export function tileLayout(count: number, bounds: { width: number; height: number }): WindowGeometry[] {
  if (count <= 0) return [];
  let cols = Math.max(1, Math.ceil(Math.sqrt(count)));
  // The first two windows normally sit side by side. With both sidebars open
  // at an 800px viewport the centre pane cannot hold two minimum-width
  // columns, but it can hold two rows; stack that pair instead of clipping it.
  if (
    count === 2 &&
    bounds.width < 2 * TILE_MIN_W + 3 * TILE_GUTTER &&
    bounds.height >= 2 * TILE_MIN_H + 3 * TILE_GUTTER
  ) cols = 1;
  const rows = Math.max(1, Math.ceil(count / cols));
  const cellW = Math.max(TILE_MIN_W, (bounds.width - TILE_GUTTER * (cols + 1)) / cols);
  const cellH = Math.max(TILE_MIN_H, (bounds.height - TILE_GUTTER * (rows + 1)) / rows);
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    return {
      x: TILE_GUTTER + col * (cellW + TILE_GUTTER),
      y: TILE_GUTTER + row * (cellH + TILE_GUTTER),
      w: cellW,
      h: cellH,
    };
  });
}

/** A cascade layout for ALL `count` windows at once (item 6's "Cascade
 *  Windows" command) — distinct from `cascadeGeometry` above, which places
 *  only ONE new window at a given index. Reuses the same offset step so
 *  cascading N windows looks identical to N windows each freshly created in
 *  turn via `cascadeGeometry`. */
export function cascadeLayout(count: number): WindowGeometry[] {
  return Array.from({ length: count }, (_, i) => cascadeGeometry(i));
}

/** Window ids in Z-order, back-to-front (ascending z) — the item-6 upgrade to
 *  focus cycling, replacing v1's plain creation-order input to `cycleWindow`.
 *  A stable sort, so windows that have never been raised (equal z) keep their
 *  creation order — identical to v1 in the common case where nothing has
 *  been raised yet. */
export function zOrderIds(windows: readonly PlotWindow[]): string[] {
  return [...windows].sort((a, b) => a.z - b.z).map((w) => w.id);
}

// ── Default window titles + rename dedupe (item 10) ─────────────────────────

/** The title a window CURRENTLY displays — matches `PlotWindowFrame`'s own
 *  fallback chain (explicit title, else its bound dataset's name, else
 *  "Untitled graph") so a fresh window's computed default can be deduped
 *  against what's already showing. */
export function displayedWindowTitle(
  win: Pick<PlotWindow, "title" | "datasetId">,
  datasets: readonly { id: string; name: string }[],
): string {
  if (win.title) return win.title;
  const name = win.datasetId ? datasets.find((d) => d.id === win.datasetId)?.name : undefined;
  return name || "Untitled graph";
}

/** A default title for a NEW window named `baseName`, deduped against
 *  `existingTitles` (each already resolved via `displayedWindowTitle`) by
 *  appending " (2)", " (3)", … — so two windows that would otherwise show the
 *  identical name (e.g. two windows bound to the same dataset) are
 *  distinguishable at a glance (item 10). A user's own explicit rename
 *  (`renameWindow`) is never deduped — this only applies to computed
 *  defaults at creation time. */
export function dedupeWindowTitle(baseName: string, existingTitles: readonly string[]): string {
  if (!existingTitles.includes(baseName)) return baseName;
  let n = 2;
  while (existingTitles.includes(`${baseName} (${n})`)) n++;
  return `${baseName} (${n})`;
}

/** The seed view for "New Graph Window" (and the workspace "+ Plot" button):
 *  a clone of the focused view, the plan's fast-compare workflow, but in the
 *  plain XY plot mode. The plot MODE is per window (figures audit #9): a
 *  Statistics bar chart or a polar plot leaked into every window opened from
 *  it. */
export function newGraphWindowView(source: PlotView): PlotView {
  return { ...snapshotView(source), statMode: false, polarMode: false, chart: undefined };
}

/** True for the computed default title of a window bound to `datasetName`:
 *  blank, the name itself, or its " (n)" dedupe ("Untitled graph" likewise
 *  for an unbound window). With `pages` (the store's `originFigures`) the
 *  label of an imported Origin page counts too: a window opened for a page
 *  is named after it. Anything else is a title the user typed. */
export function isDefaultWindowTitle(title: string, datasetName: string | undefined, pages: readonly OriginFigureEntry[] = []): boolean {
  const bare = title.replace(/ \(\d+\)$/, "");
  return !title || [datasetName || "Untitled graph", ...pages.map(figureLabel)].some((base) => base === title || base === bare);
}

/** The title `win` carries once rebound to a dataset named `nextName`
 *  (figures audit B1): a computed default follows the new dataset, deduped
 *  against every OTHER window's displayed title; blank stays blank (it
 *  already displays the bound dataset's name); a title the user typed is
 *  kept. Before this, a window created for "xyz_idx.csv" kept that title
 *  while showing decay2, and a figure saved from it was named after the
 *  wrong data. `pages` (the store's `originFigures`): a page's label is
 *  computed too, so a worksheet opened over a page does not keep its name. */
export function reboundWindowTitle(
  windows: readonly Pick<PlotWindow, "id" | "title" | "datasetId">[],
  datasets: readonly { id: string; name: string }[],
  win: Pick<PlotWindow, "id" | "title" | "datasetId">,
  nextName: string | undefined,
  pages?: readonly OriginFigureEntry[],
): string {
  const prevName = datasets.find((d) => d.id === win.datasetId)?.name;
  if (win.title === "" || !isDefaultWindowTitle(win.title, prevName, pages)) return win.title;
  const others = windows.filter((w) => w.id !== win.id).map((w) => displayedWindowTitle(w, datasets));
  return dedupeWindowTitle(nextName || "Untitled graph", others);
}

/** Dataset-removal semantics are implemented in `store/windowDocuments.ts`: when datasets are
 *  deleted from the store — the single helper `removeDataset`/
 *  `removeSelected`/`removeDatasets` in `store/useApp.ts` all call, so the
 *  "never force-close a window" rule (decision #4) applies uniformly: a
 *  plain `kind:"plot"`/`"snapshot"`-adjacent window's `datasetId` nulls out
 *  (its existing behaviour), and a `kind:"panel"` window's `panel.
 *  datasetIds` drops the removed ids (item 19's "a removed dataset drops
 *  out of the panel" — the render layer already treats a missing id as an
 *  empty slot, and an empty `datasetIds` as the whole-window empty state).
 *  Identity (same window object) when nothing on it changed, so callers
 *  that spread this into other patch fields don't force needless re-renders. */
// Edge/sibling drag-snapping (item 12) moved to lib/windowSnap.ts (F2.3j) —
// pure window-geometry math with no PlotView involvement, extracted to fund
// the region-shades sanitizer below under this module's own size ratchet.
