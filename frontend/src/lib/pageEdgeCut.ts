// A panel standing PARTLY off its Origin page is cut at the page edge, as Origin cuts it (F-373). This is the SCREEN's
// half of one rule; the export's is `calc/figure_page_cut.visible_page_rect`, the same arithmetic. Both are pinned by
// `tests/fixtures/wire/page_cut.json` (`pageEdgeCut.test.ts`, `tests/test_figure_page_cut.py`).
//
// The panel is DRAWN at its true place and the page edge cuts it: what stays on the page is drawn, what is past it is
// not. It is refused (null) instead when the cut would take its y axis (the frame starts left of, or above, the page: the
// ticks and the title sit outside the frame, off the page) or more than half of its plot (a frame that far out is more
// likely a mismatched decode than a layer the author meant to cut).
import type { NormalizedFrameRect } from "./originPanels";

/** The share of the plot, each way, that must stay on the page. */
export const PAGE_KEEP_FRACTION = 0.5;
const EPS = 1e-6;

/** The part of a page-normalised rect that lies on the page, or null when the panel must be refused. A rect wholly on
 *  the page comes back unchanged. */
export function visiblePageRect(r: NormalizedFrameRect): NormalizedFrameRect | null {
  const { left: x, top: y, width: w, height: h } = r;
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  if (x < -EPS || y < -EPS || x >= 1 || y >= 1) return null;
  const vw = Math.min(x + w, 1) - x;
  const vh = Math.min(y + h, 1) - y;
  if (vw < PAGE_KEEP_FRACTION * w - EPS || vh < PAGE_KEEP_FRACTION * h - EPS) return null;
  if (x + w <= 1 + EPS && y + h <= 1 + EPS) return r;
  return { left: x, top: y, width: vw, height: vh };
}

/** How far a panel's OUTER box (plot area plus axis bands, host px) reaches past the page box, per side: the px the
 *  stage clips off it. All zero for a panel on the page. */
export function pageCutPx(
  outer: { left: number; top: number; width: number; height: number },
  page: { left: number; top: number; width: number; height: number },
): { r: number; b: number } {
  return {
    r: Math.max(0, outer.left + outer.width - (page.left + page.width)),
    b: Math.max(0, outer.top + outer.height - (page.top + page.height)),
  };
}
