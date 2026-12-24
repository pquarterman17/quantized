// Pure layout math for Origin-style shared-axis "wall" stacking in the
// spatial multi-panel grid (item B, decode-plan #36 residual — PNR.opj
// Book14 Graph11, an 8-panel spin-asymmetry figure): panels vertically
// adjacent in the same grid COLUMN that share an x-range sit FLUSH (no
// vertical gap between them — the shared edge reads as one "wall"), every
// panel stays fully boxed (`showAxisBox`, already on by default), and only
// the bottom-most panel of such a run shows x tick values + the x axis
// title. Side-by-side COLUMNS are never fused (they may plot unrelated
// quantities even when their x-ranges coincidentally match — the rule is
// scoped to vertical adjacency only, matching how Origin itself only shares
// an axis down a column).
//
// Kept out of `useMultiPanelStage.ts` so the column/flush/suppression math
// is independently unit-testable (no store, no uPlot, no DOM) and that hook
// doesn't re-bloat past its own convention ceiling every time a multi-panel
// feature lands.
//
// CSS Grid's `gap` shorthand is ONE uniform value for every row boundary, so
// it cannot express "flush here, normal gap there" — the render layer
// switches the spatial grid from CSS Grid auto-sizing to explicit pixel
// rects. Trusted decoded frames use `spatialPixelRects` so unequal sizes,
// source gaps, and spanning panels survive; ordinal/untrusted layouts use
// `rowBoundaryGaps`/`columnWidths`/`rowHeights`/`cumulativeOffsets`.

import type { SpatialPanel } from "./multipanel";
import type { NormalizedFrameRect } from "./originPanels";
import type { PanelFit } from "./panelFit";

// `PanelFit` / `PANEL_FITS` / `nextPanelFit` live in the leaf lib/panelFit.ts
// (bundle diet slice 12): the plot-view store and model need them at startup,
// the geometry below only once a spatial multi-panel page renders or exports.
// Re-exported so existing importers are unchanged.
export { PANEL_FITS, nextPanelFit, type PanelFit } from "./panelFit";

/** Default tolerance for "the same x axis", as a fraction of the larger
 *  span — generous enough for float rounding in decoded page-unit/axis-
 *  range values, tight enough not to fuse two genuinely different ranges
 *  that happen to sit close together. */
export const SHARED_X_TOL_FRACTION = 1e-3;

/** Two ranges within a relative tolerance (scaled off the larger span) —
 *  Origin's own shared-axis stacks decode identical x_from/x_to per layer,
 *  but this allows a little slop rather than requiring bit-exact equality. */
function rangesMatch(a: readonly [number, number], b: readonly [number, number], tolFraction: number): boolean {
  const span = Math.max(Math.abs(a[1] - a[0]), Math.abs(b[1] - b[0]), 1e-12);
  const tol = tolFraction * span;
  return Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;
}

/** The subset of a `SpatialPanel` this module's geometry needs — kept
 *  narrow (`Pick`) so tests can build plain fixtures without the rest of the
 *  panel's plot-selection fields. */
export type PanelPos = Pick<SpatialPanel, "row" | "col" | "xLim" | "inset"> & Partial<Pick<SpatialPanel, "pageRect" | "placed" | "fmt">>;

/** The import's own stack. One X axis is shared only where the lower frame meets the upper one: across a gap Origin shows
 *  each layer's own numbers and title. A layer whose file hides the numbers, or draws no X axis on either side, stays
 *  without them. Frames that are not known count as meeting. */
function unplacedFlush(a: PanelPos, b: PanelPos): boolean {
  const x = a.fmt?.x?.lines;
  if (x?.labels?.show === false || (x?.line?.show === false && x.opposite?.line === false)) return true;
  return !a.pageRect || !b.pageRect || b.pageRect.top - (a.pageRect.top + a.pageRect.height) <= FLUSH_TOL;
}

/** Two panels the user placed (or one of them) still touch as a flush stack: the lower one's top meets the upper one's bottom and
 *  they stand one over the other with the same left and width. A frame that leaves the run is drawn with its own X axis. */
const FLUSH_TOL = 0.004;
function stillFlush(a: PanelPos, b: PanelPos): boolean {
  if (!a.placed && !b.placed) return unplacedFlush(a, b);
  const p = a.pageRect;
  const q = b.pageRect;
  return !!p && !!q && Math.abs(p.top + p.height - q.top) <= FLUSH_TOL && Math.abs(p.left - q.left) <= FLUSH_TOL && Math.abs(p.width - q.width) <= FLUSH_TOL;
}

export interface PixelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Largest recovered-layout rectangle of `aspectRatio` that fits within the host,
 * centered on the unused axis. */
export function fittedLayoutRect(aspectRatio: number, totalWidth: number, totalHeight: number): PixelRect {
  const hostAspect = totalWidth / totalHeight;
  if (hostAspect > aspectRatio) {
    const width = totalHeight * aspectRatio;
    return { left: (totalWidth - width) / 2, top: 0, width, height: totalHeight };
  }
  const height = totalWidth / aspectRatio;
  return { left: 0, top: (totalHeight - height) / 2, width: totalWidth, height };
}

/** The page's own box inside a `totalWidth` x `totalHeight` host: the page letterboxed by its aspect (`pageSetup`, else
 *  the decoded `pageAspect`), or null without one. The "page" fit places every panel in it, and the stage cuts a panel
 *  that stands past its edge there (`visiblePageRect` below). */
export function pagePixelBox(
  panels: readonly Pick<SpatialPanel, "pageAspect">[],
  totalWidth: number,
  totalHeight: number,
  pageSetup?: { width: number; height: number } | null,
): PixelRect | null {
  const aspect =
    pageSetup && pageSetup.width > 0 && pageSetup.height > 0
      ? pageSetup.width / pageSetup.height
      : panels[0]?.pageAspect;
  return aspect != null && Number.isFinite(aspect) && aspect > 0 ? fittedLayoutRect(aspect, totalWidth, totalHeight) : null;
}

/** Scale trusted normalized frame rectangles into the current stage. Returns
 *  null as an all-or-nothing fail-closed signal if any panel lacks a valid
 *  rectangle, keeping ordinal/non-Origin layouts on the equal-grid path.
 *
 *  `mode` (ORIGIN_FILE_DECODE_PLAN #54) chooses how the composition fills the
 *  host: `"frames"` (default — letterbox the frames' bounding box, PR #47's
 *  behaviour, byte-identical to the pre-#54 call), `"window"` (fill the host,
 *  aspect ignored), or `"page"` (letterbox the full page — aspect from
 *  `pageSetup`, else the decoded `pageAspect` — and place each panel at its
 *  TRUE page coordinates via `pageRect`). `"page"` falls back to `"frames"`
 *  when the page geometry is missing (no `pageRect` on a panel). Passing no
 *  `mode` reproduces the old signature exactly. */
export function spatialPixelRects(
  panels: readonly Pick<SpatialPanel, "frameRect" | "layoutAspect" | "pageRect" | "pageAspect">[],
  totalWidth: number,
  totalHeight: number,
  mode: PanelFit = "frames",
  pageSetup?: { width: number; height: number } | null,
): PixelRect[] | null {
  // "page" mode: place each panel at its PAGE-relative rect inside the
  // letterboxed FULL page. Needs a valid `pageRect` on every panel and a
  // positive page aspect (from `pageSetup`, else the decoded `pageAspect`);
  // otherwise fall through to frame-based placement below.
  if (mode === "page") {
    const pageRects = pageValidRects(panels);
    const page = pagePixelBox(panels, totalWidth, totalHeight, pageSetup);
    if (pageRects && page) {
      return pageRects.map((rect) => ({
        left: Math.round(page.left + rect.left * page.width),
        top: Math.round(page.top + rect.top * page.height),
        width: Math.max(1, Math.round(rect.width * page.width)),
        height: Math.max(1, Math.round(rect.height * page.height)),
      }));
    }
  }
  if (panels.length === 0 || panels.some((panel) => {
    const rect = panel.frameRect;
    return !rect || ![rect.left, rect.top, rect.width, rect.height].every(Number.isFinite)
      || rect.left < 0 || rect.top < 0 || rect.width <= 0 || rect.height <= 0
      || rect.left + rect.width > 1 + 1e-6 || rect.top + rect.height > 1 + 1e-6;
  })) return null;
  const aspects = panels.map((panel) => panel.layoutAspect);
  const aspect = aspects[0];
  // "window" fills the host regardless of aspect (the wide-figure remedy);
  // "frames" (and a "page" that fell back here) letterbox when every panel
  // agrees on the aspect.
  const useAspect = mode !== "window"
    && aspect != null && Number.isFinite(aspect) && aspect > 0
    && aspects.every((value) => value != null && Math.abs(value - aspect) <= 1e-9);
  const page = useAspect
    ? fittedLayoutRect(aspect, totalWidth, totalHeight)
    : { left: 0, top: 0, width: totalWidth, height: totalHeight };
  return panels.map(({ frameRect: rect }) => ({
    left: Math.round(page.left + rect!.left * page.width),
    top: Math.round(page.top + rect!.top * page.height),
    width: Math.max(1, Math.round(rect!.width * page.width)),
    height: Math.max(1, Math.round(rect!.height * page.height)),
  }));
}

/** Every panel's `pageRect` as a plain list when ALL are present and on the page
 *  (positive extent; one partly past the edge counts while `visiblePageRect` keeps it) — else null (fail-closed, mirrors the frame-rect
 *  guard). Keeps the "page" branch readable; also the shared "can this
 *  spatial view export at true page coordinates?" check (lib/spatialPageExport,
 *  #54 residual) — the fit mode and the export command must never disagree
 *  about which panel sets count as a valid page layout. */
export function pageValidRects(
  panels: readonly Pick<SpatialPanel, "pageRect">[],
): NormalizedFrameRect[] | null {
  if (panels.length === 0) return null;
  const out: NormalizedFrameRect[] = [];
  for (const { pageRect: rect } of panels) {
    // A panel may stand partly off the page: it is drawn at its true place and cut at the edge (`visiblePageRect` below).
    if (!rect || !visiblePageRect(rect)) return null;
    out.push(rect);
  }
  return out;
}

/** True when `panel` shares its x-range (within tolerance) with whatever
 *  panel sits directly below it in the SAME grid column — false when
 *  nothing is there, or the ranges disagree. This one predicate drives both
 *  `rowBoundaryGaps` (should this row boundary be flush?) and
 *  `suppressedXIndices` (should THIS panel hide its x axis?), so the two
 *  can never disagree with each other. */
export function sharesXWithPanelBelow(
  panel: PanelPos,
  panels: readonly PanelPos[],
  tolFraction = SHARED_X_TOL_FRACTION,
): boolean {
  if (panel.inset) return false; // an inset has no neighbour below: it sits inside its parent
  const below = panels.find((q) => !q.inset && q.row === panel.row + 1 && q.col === panel.col);
  return !!below && rangesMatch(panel.xLim, below.xLim, tolFraction) && stillFlush(panel, below);
}

/** Per-row-boundary vertical gap in px (length `rows - 1`, index i = the
 *  boundary between row i and row i+1): 0 when EVERY column present in BOTH
 *  rows shares its x-axis across that boundary (a flush "wall" seam), the
 *  normal `gap` px otherwise. A column missing a panel in either row simply
 *  doesn't constrain that boundary; a boundary with no column pairs at all
 *  defaults to the normal gap (nothing to share, so nothing to fuse).
 *  Conservative by design: any single disagreeing column keeps the WHOLE
 *  boundary at the normal gap, so a mixed grid never fuses rows that aren't
 *  uniformly shared across every column. */
export function rowBoundaryGaps(
  panels: readonly PanelPos[],
  rows: number,
  gap = 8,
  tolFraction = SHARED_X_TOL_FRACTION,
): number[] {
  const out: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    const pairs = panels.filter(
      (p) => !p.inset && p.row === r && panels.some((q) => !q.inset && q.row === r + 1 && q.col === p.col),
    );
    const flush = pairs.length > 0 && pairs.every((p) => sharesXWithPanelBelow(p, panels, tolFraction));
    out.push(flush ? 0 : gap);
  }
  return out;
}

/** Array-indices (into the SAME `panels` array passed in) whose x tick
 *  values + axis title should be suppressed: every panel with a flush-shared
 *  neighbor directly below it. Mirrors Origin's own idiom — the shared x
 *  axis is drawn once, at the bottom of the run, while every panel above it
 *  keeps its own full box ("wall"). A panel with no shared neighbor below
 *  (an ordinary standalone/side-by-side panel) is never suppressed. */
export function suppressedXIndices(
  panels: readonly PanelPos[],
  tolFraction = SHARED_X_TOL_FRACTION,
): Set<number> {
  const out = new Set<number>();
  panels.forEach((p, i) => {
    if (sharesXWithPanelBelow(p, panels, tolFraction)) out.add(i);
  });
  return out;
}

/** Column pixel widths for `cols` EQUAL-width columns filling `totalWidth`
 *  px, with the uniform `gap` px between adjacent columns (item B only
 *  varies ROW gaps — side-by-side columns keep the plain, uniform spacing
 *  `multipanel.cellSize` already used). Never below 1px. */
export function columnWidths(cols: number, totalWidth: number, gap = 8): number[] {
  if (cols <= 0) return [];
  const w = Math.max(1, Math.floor((totalWidth - (cols - 1) * gap) / cols));
  return new Array(cols).fill(w);
}

/** Row pixel heights for `rows` EQUAL-height rows filling `totalHeight` px,
 *  given a PER-BOUNDARY gap array (`rowBoundaryGaps`) instead of one uniform
 *  gap — item B's generalization of the old uniform-gap row math: a flush
 *  boundary consumes 0 px instead of `gap`, so those two rows still render
 *  the SAME height as every other row, just closer together. `rowGaps` must
 *  have length `rows - 1` (as `rowBoundaryGaps` returns); a shorter/absent
 *  entry is treated as 0. Never below 1px. */
export function rowHeights(rows: number, totalHeight: number, rowGaps: readonly number[]): number[] {
  if (rows <= 0) return [];
  const usedGap = rowGaps.slice(0, rows - 1).reduce((a, b) => a + b, 0);
  const h = Math.max(1, Math.floor((totalHeight - usedGap) / rows));
  return new Array(rows).fill(h);
}

/** Cumulative pixel offset BEFORE each entry of `sizes` — entry i is the sum
 *  of every earlier size plus every earlier gap. `gaps` is either one
 *  uniform number (columns: item B doesn't vary these) or a per-boundary
 *  array of length `sizes.length - 1` (rows: `rowBoundaryGaps`'s output).
 *  This is the one shared placement primitive both the initial spatial
 *  layout and every ResizeObserver tick use — pulled out once instead of
 *  reimplementing the running-sum inline. */
export function cumulativeOffsets(sizes: readonly number[], gaps: readonly number[] | number): number[] {
  const out: number[] = [];
  let acc = 0;
  for (let i = 0; i < sizes.length; i++) {
    out.push(acc);
    const g = typeof gaps === "number" ? gaps : (gaps[i] ?? 0);
    acc += sizes[i] + g;
  }
  return out;
}

// ---- Origin page labels (F-366, F-368) ----
// Origin page labels on a spatial page (F-366, F-368): the "(a)" Origin pins to the PAGE above and left of a panel. Each
// is `{u, v}`, its top-left corner as fractions of its OWN panel's frame (u from the frame's left edge, v down from its top
// edge; negative above / left of it), so it stays beside that panel in every fit mode, after a resize and in both exports.
// `pageLabelXY` is the ONE position function: the stage's text layer calls it with the panel's frame in pixels, and the
// export's `calc/figure_page_labels.page_label_xy` is the same arithmetic on the page-normalised frame. Both are pinned by
// `tests/fixtures/wire/page_labels.json`. Lazy: only the spatial stage, its apply and the page export reach this.
/** A frame rectangle in any unit with a top-left origin. */
export interface FrameRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** One label of a spatial panel. `figureId` and `index` name where it lives (the figure entry's `page_notes`). */
export interface PageLabel {
  text: string;
  u: number;
  v: number;
  figureId: string;
  index: number;
}

/** The label's corner in `frame`'s own units: `left + u * width`, `top + v * height`. */
export const pageLabelXY = (frame: FrameRect, l: Pick<PageLabel, "u" | "v">): { x: number; y: number } => ({
  x: frame.left + l.u * frame.width,
  y: frame.top + l.v * frame.height,
});

/** The label's corner moved clear of its frame (`calc.figure_page_labels.clear_page_label`, pinned by `tests/fixtures/wire/page_labels.json`):
 *  a label whose box (`w` by `h`) straddles the frame's left edge or its top edge, or sits over the column of tick numbers left of the frame
 *  (`band` wide), stands over the frame's top edge instead, `gap` above it, at the same x. Then a label that touches an axis title of ANY
 *  panel of the page (`avoid`, the titles' boxes) stands `gap` above that title, at the same x, until nothing is touched. A label wholly
 *  inside, wholly outside, or clear of the frame, its tick numbers and every title stays. Any unit with a top-left origin. */
export function clearPageLabel(frame: FrameRect, at: { x: number; y: number }, size: { w: number; h: number }, band: number, gap: number, avoid: readonly FrameRect[] = []): { x: number; y: number } {
  const { x, y } = at;
  const { left, top, width, height } = frame;
  const inY = y + size.h > top && y < top + height;
  const onLeft = x < left && x + size.w > left - band && inY;
  const onTop = y < top && y + size.h > top && x + size.w > left && x < left + width;
  let at2 = onLeft || onTop ? { x, y: top - gap - size.h } : { x, y };
  for (let n = 0; n <= avoid.length; n++) {
    const touched = avoid.filter((a) => at2.x < a.left + a.width && a.left < at2.x + size.w && at2.y < a.top + a.height && a.top < at2.y + size.h);
    if (!touched.length) break;
    at2 = { x: at2.x, y: Math.min(...touched.map((a) => a.top)) - gap - size.h };
  }
  return at2;
}

/** `clearPageLabel` for a label's `text` at font size `em`: its box about 0.6 em a character wide and 1.3 em tall, the band 2.5 em (the tick
 *  numbers), the gap 0.25 em. The export measures the real text; the rest of the rule is this. */
export const clearLabelAt = (frame: FrameRect, at: { x: number; y: number }, text: string, em: number, avoid: readonly FrameRect[] = []): { x: number; y: number } =>
  clearPageLabel(frame, at, { w: text.length * em * 0.6, h: em * 1.3 }, em * 2.5, em * 0.25, avoid);

type Source = { id: string; figure: { page_notes?: { text: string; u: number; v: number }[] } };

/** The labels of one panel: the notes of every figure entry it stands for. A label whose text holds markup (a dollar sign or a backslash) is
 *  not drawn (the layer shows plain text), and neither is one with a non-finite position. */
export function pageLabelsFor(figureIds: readonly string[] | undefined, entries: readonly Source[]): PageLabel[] {
  const out: PageLabel[] = [];
  for (const id of figureIds ?? []) {
    entries.find((e) => e.id === id)?.figure.page_notes?.forEach((n, index) => {
      if (n.text.trim() && !/[$\\]/.test(n.text) && Number.isFinite(n.u) && Number.isFinite(n.v)) {
        out.push({ text: n.text, u: n.u, v: n.v, figureId: id, index });
      }
    });
  }
  return out;
}

// ---- A frame partly off its page (F-373) ----
// A panel standing PARTLY off its Origin page is cut at the page edge, as Origin cuts it (F-373). This is the SCREEN's
// half of one rule; the export's is `calc/figure_page_cut.visible_page_rect`, the same arithmetic. Both are pinned by
// `tests/fixtures/wire/page_cut.json` (`pageEdgeCut.test.ts`, `tests/test_figure_page_cut.py`).
//
// The panel is DRAWN at its true place and the page edge cuts it: what stays on the page is drawn, what is past it is
// not. It is refused (null) instead when the cut would take its y axis (the frame starts left of, or above, the page: the
// ticks and the title sit outside the frame, off the page) or more than half of its plot (a frame that far out is more
// likely a mismatched decode than a layer the author meant to cut).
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
