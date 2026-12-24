// Where a NEW floating tool window (Ternary, Power, Resample, Map analysis: panels
// with no saved position and no x of their own) first opens (acceptance 5, u11).
// They used to open at a fixed top-left corner, over the layout toolbar and the
// plot's own toolbar. Now: beside the focused plot when there is room (right of
// it, else left of it), and otherwise inside it, but BELOW the plot toolbar unless that leaves under 400 px of window (then higher, so the body is not clipped).
// A saved or explicit position still wins (the caller only asks when it has none).
//
// `placeBesidePlot` is pure; `placeNewToolWindow` reads the live boxes once.

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PlacementInput {
  width: number;
  viewport: { width: number; height: number };
  /** The focused plot's body (uPlot), or null when none is on screen. */
  plot: Box | null;
  /** The plot's floating toolbar, which a window must never cover. */
  toolbar: Box | null;
  /** Right edge of the Library, which a window opens clear of. */
  libraryRight: number;
  /** The desk's top edge (below the menu and layout toolbar rows). */
  deskTop: number;
  /** The position used when there is no plot to sit beside. */
  fallback: { x: number; y: number };
}

const GAP = 8;
/** The status bar a floating window's bottom edge stays above (lib/toolwindow.ts STATUS_BAR_HEIGHT). */
const STATUS_BAR = 24;
/** The least height a window opened INSIDE a low plot keeps: its body is then at least this tall (scrolling the rest),
 *  instead of a sliver under the plot's toolbar with its text cut off. */
const MIN_ROOM = 400;

/** The top-left of a new tool window of `width`. */
export function placeBesidePlot(i: PlacementInput): { x: number; y: number } {
  const { plot, toolbar, viewport, width } = i;
  if (!plot) {
    const x = i.libraryRight > 0 ? Math.max(i.fallback.x, Math.round(i.libraryRight) + GAP) : i.fallback.x;
    return { x, y: Math.max(i.fallback.y, i.deskTop + GAP) };
  }
  const top = Math.max(plot.top, i.deskTop);
  // Beside: right of the plot, then left of it (clear of the Library).
  if (plot.right + GAP + width <= viewport.width - GAP) return { x: Math.round(plot.right + GAP), y: Math.round(top) };
  if (plot.left - GAP - width >= i.libraryRight + GAP) return { x: Math.round(plot.left - GAP - width), y: Math.round(top) };
  // No room beside it: inside the plot, against its right edge, under the toolbar.
  const below = Math.max(top, (toolbar?.bottom ?? top) + GAP);
  const x = Math.max(i.libraryRight + GAP, Math.min(plot.right - width - GAP, viewport.width - width - GAP));
  // A plot low on the screen leaves little room under its toolbar: open higher (over that toolbar) rather than clipped.
  const roomy = Math.max(i.deskTop + GAP, viewport.height - STATUS_BAR - MIN_ROOM);
  return { x: Math.round(x), y: Math.round(Math.min(below, roomy)) };
}

const boxOf = (el: Element | null | undefined): Box | null => {
  const r = el?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
};

/** Read the live layout and place a window of `width` (browser only). */
export function placeNewToolWindow(width: number, fallback: { x: number; y: number }): { x: number; y: number } {
  if (typeof document === "undefined" || typeof window === "undefined") return fallback;
  const focused = document.querySelector(".qzk-plotwin.focused .uplot");
  const plotEl = focused ?? document.querySelector(".uplot");
  const plotBox = boxOf(plotEl);
  // A plot window's own frame is the "beside" reference when it is the focused one.
  const frame = focused ? boxOf(focused.closest(".qzk-plotwin")) : null;
  const scope = plotEl?.closest(".qzk-plotwin, .qzk-stage, .qzk-wl-middle") ?? document;
  const toolbar = boxOf(scope.querySelector(".qzk-float-tools"));
  const desk = boxOf(document.querySelector(".qzk-wl-desk, .qzk-main"));
  const lib = document.querySelector(".qzk-library")?.getBoundingClientRect().right ?? 0;
  const body = boxOf(plotEl?.closest(".qzk-wl-middle, .qzk-stage"));
  return placeBesidePlot({
    width,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    plot: frame ?? body ?? plotBox,
    toolbar,
    libraryRight: lib,
    deskTop: desk?.top ?? 0,
    fallback,
  });
}

/** How far each further window is offset from one already standing at its spot. */
export const CASCADE_STEP = 24;
/** What stays on screen under a cascaded window's title bar. */
const CASCADE_BODY = 200;

/** `base`, or the first 24 px step from it (down and right, else down and left)
 *  where no open window already stands, clamped to the viewport. */
export function cascadePosition(
  base: { x: number; y: number },
  taken: readonly { x: number; y: number }[],
  viewport: { width: number; height: number },
  width: number,
): { x: number; y: number } {
  const maxX = Math.max(0, viewport.width - width - GAP);
  const maxY = Math.max(0, viewport.height - STATUS_BAR - CASCADE_BODY);
  const free = (p: { x: number; y: number }) =>
    !taken.some((t) => Math.abs(t.x - p.x) < CASCADE_STEP / 2 && Math.abs(t.y - p.y) < CASCADE_STEP / 2);
  for (const dir of [1, -1]) {
    for (let k = 0; k <= taken.length; k++) {
      const p = {
        x: Math.round(Math.max(0, Math.min(maxX, base.x + dir * k * CASCADE_STEP))),
        y: Math.round(Math.max(0, Math.min(maxY, base.y + k * CASCADE_STEP))),
      };
      if (free(p)) return p;
    }
  }
  return base;
}
