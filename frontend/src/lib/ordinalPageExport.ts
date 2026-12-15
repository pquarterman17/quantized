// "Export figure" / "Export page" for an imported Origin page whose layer positions did NOT decode (the ordinal page).
// Such a page has no `frameRect`, no `pageRect` and no page size, and the stage draws it as an equal grid of cells
// (`useMultiPanelStage`: `columnWidths` x `rowHeights` with the `rowBoundaryGaps` seams, one column per ordinal stack). It used
// to be refused for want of positions. It now exports AT THE SCREEN'S PROPORTIONS: the cells are computed by the SAME functions
// the stage calls, in the stage's own pixel box (measured from the open window, else `fallbackBox`), and laid on a figure of
// the user's size with the bands of inches every framed export keeps (`FRAMED_BANDS_IN`). The result is each panel with a
// `pageRect`, so `buildSpatialPageRequest` sends it through the one /api/export/figure-page route, band polish and all.
// It is NOT Origin's layout (that was not stored in the file); the dialog says so (`ORDINAL_NOTE`).

import { defaultPageSetup } from "./pageGeometry";
import type { SpatialPanel } from "./multipanel";
import { spatialGridSize } from "./multipanel";
import { columnWidths, cumulativeOffsets, pageValidRects, rowBoundaryGaps, rowHeights, suppressedXIndices } from "./panelLayout";
import { FRAMED_BANDS_IN, FRAMED_COLUMN_IN, FRAMED_MAX_IN, LEAST_PLOT_IN } from "./framedPageExport";
import type { PageSetup } from "./pagesetup";

/** The gap the stage leaves between cells (`GRID_GAP` of `useMultiPanelStage`). */
export const STAGE_GAP_PX = 8;
/** The cell of the fallback stage when no window shows the page (a Library export): the default plot aspect, 1.6 : 1. */
export const FALLBACK_CELL_PX = { w: 640, h: 400 };

/** The one line the dialog shows, so the user knows this is not Origin's own layout. */
export const ORDINAL_NOTE = "This page's layout was not stored in the Origin file: the export uses the on-screen arrangement";

const good = (v: number | undefined | null): v is number => v != null && Number.isFinite(v) && v > 0;

/** True when the stage draws the page as the equal grid: no panel has a trusted frame, none is an inset, and the page positions
 *  are not all usable (`pageValidRects`, the stage's own test). A `pageRect` an ordinal page still carries (its frame and page
 *  decoded but did not tile or fit) does not count. A page with SOME trusted frames is another failure and keeps its refusal. */
export function isOrdinalPage(panels: readonly SpatialPanel[] | null): boolean {
  return !!panels && panels.length > 0 && panels.every((p) => !p.frameRect && !p.inset) && pageValidRects(panels) === null;
}

/** The stage's pixel box of the open window that shows `panelCount` panels, or null when none does (no window open, hidden,
 *  several windows with other pages, or two windows with as many panels). The host is the parent of the panel divs, the element `useMultiPanelStage` sizes by. */
export function screenStageBox(doc: Document, panelCount: number): { w: number; h: number } | null {
  const hosts = new Set<HTMLElement>();
  doc.querySelectorAll<HTMLElement>(".qzk-spatial-panel").forEach((el) => el.parentElement && hosts.add(el.parentElement));
  const matches = [...hosts].filter((host) => host.querySelectorAll(":scope > .qzk-spatial-panel").length === panelCount && good(host.clientWidth) && good(host.clientHeight));
  // Two windows with as many panels cannot be told apart: fail closed to the default proportions (the dialog says so).
  return matches.length === 1 ? { w: matches[0].clientWidth, h: matches[0].clientHeight } : null;
}

/** The stage box when no window shows the page: every cell at the default aspect, the stage's own gaps between. */
export function fallbackBox(panels: readonly SpatialPanel[]): { w: number; h: number } {
  const { rows, cols } = spatialGridSize(panels);
  const gaps = rowBoundaryGaps(panels, rows, STAGE_GAP_PX).reduce((a, b) => a + b, 0);
  return { w: cols * FALLBACK_CELL_PX.w + (cols - 1) * STAGE_GAP_PX, h: rows * FALLBACK_CELL_PX.h + gaps };
}

/** The panels laid on a figure at the screen's proportions, and the figure's page model. `screen` is the stage's pixel box
 *  (null = the fallback). A size the user typed is honoured (one side alone: the other follows the screen's aspect); blank
 *  derives the figure from the grid and grows it, the aspect kept, until the lowest plot has `LEAST_PLOT_IN`. `measured`
 *  says whether the aspect came from the screen. Null when the panels are not an ordinal page. */
export function ordinalPage(
  panels: readonly SpatialPanel[],
  screen: { w: number; h: number } | null,
  widthIn?: number | null,
  heightIn?: number | null,
): { panels: SpatialPanel[]; pageSetup: PageSetup; measured: boolean; aspect: number } | null {
  if (!isOrdinalPage(panels)) return null;
  const { rows, cols } = spatialGridSize(panels);
  const box = screen && good(screen.w) && good(screen.h) ? screen : fallbackBox(panels);
  const aspect = box.w / box.h;
  // the stage's cells, by the stage's own functions
  const colW = columnWidths(cols, box.w, STAGE_GAP_PX);
  const rowGaps = rowBoundaryGaps(panels, rows, STAGE_GAP_PX);
  const rowH = rowHeights(rows, box.h, rowGaps);
  const colLeft = cumulativeOffsets(colW, STAGE_GAP_PX);
  const rowTop = cumulativeOffsets(rowH, rowGaps);
  // a panel that prints no x numbers has no band under it, and the panel under it none over it: the wall the screen draws
  const sharedX = suppressedXIndices(panels);
  const { l, t, r, b } = FRAMED_BANDS_IN;
  // The seam is flush only where the stage fuses the whole boundary (`rowBoundaryGaps`: every column shares x). Where it keeps its
  // normal gap, a hidden-x panel still keeps its band: dropping it put one panel's top y number on the one above's bottom number.
  const flushBelow = (p: SpatialPanel): boolean => rowGaps[p.row] === 0;
  const flushAbove = (p: SpatialPanel): boolean => p.row > 0 && rowGaps[p.row - 1] === 0 && panels.some((q, j) => sharedX.has(j) && q.col === p.col && q.row === p.row - 1);
  const bands = panels.map((p, i) => ({ t: flushAbove(p) ? 0 : t, b: sharedX.has(i) && flushBelow(p) ? 0 : b }));
  // the figure's size
  let w = good(widthIn) ? widthIn : null;
  let h = good(heightIn) ? heightIn : null;
  const derived = w === null && h === null;
  if (w === null && h === null) w = cols * FRAMED_COLUMN_IN + l + r;
  if (w === null) w = (h as number) * aspect;
  if (h === null) h = w / aspect;
  if (derived) {
    // the plots' least height: each cell's inches grow with the figure, its bands do not
    const k0 = Math.max(...panels.map((p, i) => (LEAST_PLOT_IN + bands[i].t + bands[i].b) / ((rowH[p.row] / box.h) * (h as number))));
    const room = Math.min(FRAMED_MAX_IN.w / (w as number), FRAMED_MAX_IN.h / (h as number));
    const k = Math.max(1, Math.min(k0, room));
    w = (w as number) * k;
    h = (h as number) * k;
  }
  const W = w as number;
  const H = h as number;
  const placed = panels.map((p, i) => {
    const cellL = (colLeft[p.col] / box.w) * W;
    const cellT = (rowTop[p.row] / box.h) * H;
    const cellW = (colW[p.col] / box.w) * W;
    const cellH = (rowH[p.row] / box.h) * H;
    const height = Math.max(0.05, cellH - bands[i].t - bands[i].b);
    return {
      ...p,
      pageRect: {
        left: (cellL + l) / W,
        top: (cellT + bands[i].t) / H,
        width: Math.max(0.05, cellW - l - r) / W,
        height: height / H,
      },
    };
  });
  return { panels: placed, pageSetup: { width: W, height: H, unit: "in", margins: defaultPageSetup().margins, aspectDerived: true }, measured: screen != null && box === screen, aspect };
}
