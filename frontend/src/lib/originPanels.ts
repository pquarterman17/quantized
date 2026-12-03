// Pure geometry: infer a panel grid arrangement from an Origin multi-layer
// graph window's decoded per-layer frame quads (`figure_geometry.py`, page
// units, top-left origin, y increasing downward — same convention as the
// annotation/legend position model). Store-agnostic and dataset-agnostic —
// `store/viewAppliers.ts`'s `applyOriginFigure` zips the result against each
// layer's resolved dataset/channel selection (see `originFigures.ts`'s
// `resolveFigurePanels`) to build the drawn multi-panel view.

import { area, isDegenerate, overlapArea, type FrameQuad } from "./frameGeometry";
import { insetParents } from "./originInsets";

export type { FrameQuad };

export interface PageSize {
  width: number;
  height: number;
}

export interface PanelPlacement {
  /** Index into the input `frames` array this placement is for. */
  index: number;
  row: number;
  col: number;
  /** Set when this frame is an INSET of another layer's frame
   *  (`originInsets.insetParents`): `parent` indexes the input `frames`. An
   *  inset sits in its parent's `row`/`col`, is left out of the row/column
   *  clustering and of the bounding box, and is painted above its parent. */
  inset?: { parent: number };
  /** Frame rectangle normalized to the trusted tiled frames' bounding box.
   *  Absent on ordinal fallback placements. */
  rect?: NormalizedFrameRect;
}

export interface NormalizedFrameRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PanelLayout {
  rows: number;
  cols: number;
  /** One entry per input frame, in the SAME order as the input array. */
  placements: PanelPlacement[];
  /** Width / height of the recovered frame composition. Renderers use it to
   *  letterbox the composition instead of stretching it to the stage. */
  aspectRatio?: number;
  /** True when the arrangement came from real frame geometry; false when it
   *  is the ordinal single-column fallback (a missing/degenerate frame, or
   *  frames that overlap rather than tile the page) — callers may still
   *  show it (Origin multi-layer windows are usually vertical stacks even
   *  when this run's frame decode came up empty) but shouldn't claim
   *  spatial fidelity when reporting it back to the user. */
  spatial: boolean;
}

/** Tolerance for clustering frame edges into the same row/col, as a fraction
 *  of the page span — Origin's own panel layouts use clean fractions, but
 *  tolerate real-world slop (rounding in the decoded page-unit ints). */
const CLUSTER_TOL_FRACTION = 0.08;
/** Overlap fraction — relative to BOTH frames' own areas — above which two
 *  frames are considered to occupy essentially the SAME page rectangle.
 *  Origin's double-Y idiom draws a y2 overlay layer at its host's EXACT
 *  frame (verified against the PNR/S7/Book33 corpus figure: layers 2 and 3
 *  decode byte-identical frame quads), so near-total MUTUAL overlap is a
 *  "same panel" signal — structurally different from the partial/one-sided
 *  overlap `originInsets.OVERLAP_TOL_FRACTION` guards against ( (a real multi-panel
 *  layout whose decoded frames disagree, which should still bail to the
 *  ordinal fallback). Consumed by `originFigures.coincidentOverlayGroups`, which
 *  also checks the figure-level y2-ness heuristics (dataset/curves/y-range/
 *  x-range) before treating a coincident pair as a real double-Y overlay —
 *  this predicate is pure geometry only, so a caller wanting the full
 *  picture must not skip that further check. */
const COINCIDENT_OVERLAP_FRACTION = 0.9;

/** True when `a` and `b` occupy (near enough) the same page rectangle: BOTH
 *  directions of overlap-vs-own-area must clear `COINCIDENT_OVERLAP_FRACTION`,
 *  so a large frame that merely CONTAINS a much smaller one (an inset/legend
 *  box, or the "nested, not tiled" shape `computePanelLayout`'s own fallback
 *  test already covers) never counts as coincidence. Degenerate frames never
 *  coincide. */
export function framesCoincide(a: FrameQuad, b: FrameQuad): boolean {
  if (isDegenerate(a) || isDegenerate(b)) return false;
  const ov = overlapArea(a, b);
  if (ov <= 0) return false;
  const aArea = area(a);
  const bArea = area(b);
  if (aArea <= 0 || bArea <= 0) return false;
  return ov / aArea > COINCIDENT_OVERLAP_FRACTION && ov / bArea > COINCIDENT_OVERLAP_FRACTION;
}

/** One column, input order top-to-bottom — the safe default for an Origin
 *  multi-layer window when the real geometry can't be trusted. */
function ordinalFallback(n: number): PanelLayout {
  return {
    rows: n,
    cols: 1,
    placements: Array.from({ length: n }, (_, i) => ({ index: i, row: i, col: 0 })),
    spatial: false,
  };
}

/** Cluster `values` into groups whose members are within `tol` of the
 *  group's running start (ascending scan) — returns each input's 0-based
 *  group index, aligned 1:1 with `values`' own order (not sorted order). */
function clusterIndices(values: number[], tol: number): number[] {
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
  const groupOf = new Array<number>(values.length).fill(0);
  let group = 0;
  let groupStart = values[order[0]];
  for (const idx of order) {
    if (values[idx] - groupStart > tol) {
      group++;
      groupStart = values[idx];
    }
    groupOf[idx] = group;
  }
  return groupOf;
}

/** How far a frame may exceed the declared page bound and still be trusted
 *  (page-unit rounding slop) — beyond this the frame/page pair disagree
 *  (e.g. a mismatched decode), so the geometry isn't trustworthy. Mirrors
 *  the spirit of the backend's own structural checks. */
const PAGE_SLOP_FACTOR = 1.1;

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

/** A layer frame normalized to the FULL page rectangle (0..1), or null when
 *  the page/frame is missing or degenerate. Unlike `computePanelLayout`'s
 *  bounding-box normalization (which discards the page's margins/whitespace so
 *  the frames tile edge-to-edge — PR #47), this keeps each frame's TRUE page
 *  position, for the "page" fit (#54 Stage 2). A frame that overshoots the page
 *  still normalizes while `visiblePageRect` keeps it (lib/originPanels); one that
 *  would lose its y axis or over half its plot yields null (fail-closed). */
export function pageNormalizedRect(
  frame: FrameQuad | null | undefined,
  page: PageSize | null | undefined,
): NormalizedFrameRect | null {
  if (!frame || !page || !(page.width > 0) || !(page.height > 0)) return null;
  if (isDegenerate(frame)) return null;
  const rect = {
    left: frame.left / page.width,
    top: frame.top / page.height,
    width: (frame.right - frame.left) / page.width,
    height: (frame.bottom - frame.top) / page.height,
  };
  // A frame may stand partly off the page (F-373): it is cut at the edge. `visiblePageRect` decides, and fails closed
  // when the cut would take its y axis or over half of its plot (a mismatched decode).
  if (!visiblePageRect(rect)) return null;
  return rect;
}

/** Infer a grid arrangement for a multi-layer figure's panels from their
 *  decoded frame quads (`null`/`undefined` for an undecoded layer). `page`
 *  is optional — when given, it's used to sanity-check the frames (a frame
 *  that overshoots the page bound means the frame/page pair don't agree,
 *  so the geometry is untrusted); the clustering tolerance itself is always
 *  scaled off the frames' own bounding box. Returns `spatial: false` (a
 *  plain top-to-bottom single-column stack, in input order) when any frame
 *  is missing or degenerate, when frames overlap rather than tile the page
 *  (a partial overlap, or an inset nested past one level: `originInsets`),
 *  when the page doesn't plausibly contain them, or when there is nothing
 *  to place. A frame inside exactly one other frame is an INSET: its
 *  placement carries `inset.parent`, it joins its parent's `row`/`col` and
 *  neither the clustering nor the bounding box sees it. */
export function computePanelLayout(
  frames: ReadonlyArray<FrameQuad | null | undefined>,
  page?: PageSize | null,
): PanelLayout {
  const n = frames.length;
  if (n === 0) {
    return { rows: 0, cols: 0, placements: [], spatial: false };
  }
  if (frames.some((f) => !f || isDegenerate(f))) return ordinalFallback(n);
  const quads = frames as FrameQuad[];
  // Insets (a frame inside another layer's frame) leave the tiled grid; any
  // other overlap, or an inset nested past one level, keeps the fallback.
  const parents = insetParents(quads);
  if (!parents) return ordinalFallback(n);
  const tiled = quads.map((_, i) => i).filter((i) => parents[i] === null);
  if (page && page.width > 0 && page.height > 0) {
    const maxRight = Math.max(...quads.map((f) => f.right));
    const maxBottom = Math.max(...quads.map((f) => f.bottom));
    if (maxRight > page.width * PAGE_SLOP_FACTOR || maxBottom > page.height * PAGE_SLOP_FACTOR) {
      return ordinalFallback(n); // frame/page disagree — don't trust either
    }
  }
  const grid = tiled.map((i) => quads[i]);
  const minLeft = Math.min(...grid.map((f) => f.left));
  const minTop = Math.min(...grid.map((f) => f.top));
  const bboxW = Math.max(...grid.map((f) => f.right)) - minLeft;
  const bboxH = Math.max(...grid.map((f) => f.bottom)) - minTop;
  if (bboxW <= 0 || bboxH <= 0) return ordinalFallback(n);
  const rowOf = clusterIndices(grid.map((f) => f.top), CLUSTER_TOL_FRACTION * bboxH);
  const colOf = clusterIndices(grid.map((f) => f.left), CLUSTER_TOL_FRACTION * bboxW);
  const cell = (i: number): { row: number; col: number } => {
    const k = tiled.indexOf(parents[i] ?? i);
    return { row: rowOf[k], col: colOf[k] };
  };
  return {
    rows: Math.max(...rowOf) + 1,
    cols: Math.max(...colOf) + 1,
    placements: quads.map((frame, i) => ({
      index: i,
      ...cell(i),
      ...(parents[i] !== null ? { inset: { parent: parents[i] as number } } : {}),
      rect: {
        left: (frame.left - minLeft) / bboxW,
        top: (frame.top - minTop) / bboxH,
        width: (frame.right - frame.left) / bboxW,
        height: (frame.bottom - frame.top) / bboxH,
      },
    })),
    aspectRatio: bboxW / bboxH,
    spatial: true,
  };
}
