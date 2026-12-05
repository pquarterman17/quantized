// "Arrange panels in a grid" (plan item 57, row P85; docs/panels_own_contract.md section 11): a page grid whose tracks have width and
// height RATIOS and whose panels may SPAN rows or columns, laid out as ordinary places (`PanelView.place`). Pure: the popup shows
// `guessGrid` first (read off where the frames stand now), the user edits it, `layoutGrid` gives each panel's frame, and Apply writes
// those frames as places, so the screen, "Export page", a saved file and "Origin's place" all behave as they do for a dragged panel.
// The grid itself is not saved: what a file keeps is the places it made.

import type { PlaceRect } from "./panelPlace";

export const MAX_TRACKS = 12;

export interface GridSpec {
  rows: number;
  cols: number;
  /** One positive weight per track; the tracks share the room left after the gaps in these proportions. */
  rowRatios: number[];
  colRatios: number[];
  /** Fractions of the page's width (`gapX`, between columns) and height (`gapY`, between rows). */
  gapX: number;
  gapY: number;
  /** The page's margins, fractions of its width (left, right) and height (top, bottom). */
  margin: { left: number; top: number; right: number; bottom: number };
}

/** A panel's cell, 0-based, and how many tracks it spans. */
export interface GridCell { row: number; col: number; rowSpan: number; colSpan: number }

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const sum = (a: readonly number[]) => a.reduce((s, v) => s + v, 0);

/** Why this grid and these cells cannot be laid out, or null. Overlapping cells are refused (the frames would cover each other). */
export function gridIssue(spec: GridSpec, cells: readonly GridCell[]): string | null {
  const { rows, cols } = spec;
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1 || rows > MAX_TRACKS || cols > MAX_TRACKS) return `a grid has 1 to ${MAX_TRACKS} rows and columns`;
  if (spec.rowRatios.length !== rows || spec.colRatios.length !== cols) return "every row and column needs a ratio";
  if (![...spec.rowRatios, ...spec.colRatios].every((v) => fin(v) && v > 0)) return "ratios must be positive numbers";
  const { margin: m } = spec;
  if (![spec.gapX, spec.gapY, m.left, m.top, m.right, m.bottom].every((v) => fin(v) && v >= 0)) return "gaps and margins must be numbers of 0 or more";
  if (m.left + m.right + spec.gapX * (cols - 1) >= 0.98 || m.top + m.bottom + spec.gapY * (rows - 1) >= 0.98) return "the gaps and margins leave no room for the panels";
  const used = new Set<string>();
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (![c.row, c.col, c.rowSpan, c.colSpan].every(Number.isInteger) || c.row < 0 || c.col < 0 || c.rowSpan < 1 || c.colSpan < 1) return `panel ${i + 1}: row, column and spans are whole numbers from 1`;
    if (c.row + c.rowSpan > rows || c.col + c.colSpan > cols) return `panel ${i + 1} reaches past the grid`;
    for (let r = c.row; r < c.row + c.rowSpan; r++) {
      for (let k = c.col; k < c.col + c.colSpan; k++) {
        const id = `${r}:${k}`;
        if (used.has(id)) return `panel ${i + 1} overlaps another panel in row ${r + 1}, column ${k + 1}`;
        used.add(id);
      }
    }
  }
  return null;
}

/** The start and size of every track along one axis (page fractions). */
function tracks(ratios: readonly number[], gap: number, lo: number, hi: number): { at: number[]; size: number[] } {
  const room = 1 - lo - hi - gap * (ratios.length - 1);
  const total = sum(ratios);
  const size = ratios.map((r) => (room * r) / total);
  const at: number[] = [];
  let x = lo;
  for (const s of size) {
    at.push(x);
    x += s + gap;
  }
  return { at, size };
}

/** Each cell's frame as a place. Call only for a grid `gridIssue` accepts. */
export function layoutGrid(spec: GridSpec, cells: readonly GridCell[]): PlaceRect[] {
  const x = tracks(spec.colRatios, spec.gapX, spec.margin.left, spec.margin.right);
  const y = tracks(spec.rowRatios, spec.gapY, spec.margin.top, spec.margin.bottom);
  return cells.map((c) => {
    const lastC = c.col + c.colSpan - 1;
    const lastR = c.row + c.rowSpan - 1;
    return [x.at[c.col], y.at[c.row], x.at[lastC] + x.size[lastC] - x.at[c.col], y.at[lastR] + y.size[lastR] - y.at[c.row]];
  });
}

/** Distinct start positions of `values`, nearest within `tol` merged (sorted). */
function starts(values: readonly number[], tol: number): number[] {
  const out: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    if (out.length === 0 || v - out[out.length - 1] > tol) out.push(v);
  }
  return out;
}
const nearest = (arr: readonly number[], v: number) => arr.reduce((best, a, i) => (Math.abs(a - v) < Math.abs(arr[best] - v) ? i : best), 0);

/** A grid read off where the frames stand now: the distinct left (top) edges are the columns (rows), a frame that reaches over the
 *  next start spans it, the ratios and gaps are the spacing the frames already have. A page that is no grid still gets one (each
 *  frame in its nearest cell); overlapping cells are then the popup's to report. */
export function guessGrid(rects: readonly PlaceRect[]): { spec: GridSpec; cells: GridCell[] } {
  const TOL = 0.03;
  if (rects.length === 0) return { spec: { rows: 1, cols: 1, rowRatios: [1], colRatios: [1], gapX: 0.04, gapY: 0.04, margin: { left: 0.1, top: 0.1, right: 0.05, bottom: 0.12 } }, cells: [] };
  const cx = starts(rects.map((r) => r[0]), TOL).slice(0, MAX_TRACKS);
  const cy = starts(rects.map((r) => r[1]), TOL).slice(0, MAX_TRACKS);
  const span = (edges: readonly number[], first: number, end: number) => Math.max(1, edges.filter((e, i) => i > first && e < end - TOL).length + 1);
  const cells = rects.map((r) => {
    const col = nearest(cx, r[0]);
    const row = nearest(cy, r[1]);
    return { row, col, colSpan: span(cx, col, r[0] + r[2]), rowSpan: span(cy, row, r[1] + r[3]) };
  });
  const right = Math.max(...rects.map((r) => r[0] + r[2]));
  const bottom = Math.max(...rects.map((r) => r[1] + r[3]));
  const gaps = (edges: readonly number[], pos: 0 | 1, size: 2 | 3): number => {
    const g: number[] = [];
    rects.forEach((r, i) => {
      const c = pos === 0 ? cells[i].col : cells[i].row;
      const sp = pos === 0 ? cells[i].colSpan : cells[i].rowSpan;
      if (c + sp < edges.length) g.push(edges[c + sp] - (r[pos] + r[size]));
    });
    return Math.max(0, g.reduce((t, v) => t + v, 0) / (g.length || 1));
  };
  const gapX = cx.length > 1 ? gaps(cx, 0, 2) : 0.04;
  const gapY = cy.length > 1 ? gaps(cy, 1, 3) : 0.04;
  // a track is as big as the frames that stand in it alone (the page's gaps may differ; one gap is kept, the mean)
  const sizes = (edges: readonly number[], pos: 0 | 1, size: 2 | 3, end: number, gap: number) =>
    edges.map((e, t) => {
      const own = rects.flatMap((r, i) => ((pos === 0 ? cells[i].col : cells[i].row) === t && (pos === 0 ? cells[i].colSpan : cells[i].rowSpan) === 1 ? [r[size]] : []));
      return own.length ? Math.max(...own) : Math.max(0.01, (t + 1 < edges.length ? edges[t + 1] - gap : end) - e);
    });
  const spec: GridSpec = {
    rows: cy.length, cols: cx.length,
    colRatios: unit(sizes(cx, 0, 2, right, gapX)), rowRatios: unit(sizes(cy, 1, 3, bottom, gapY)),
    gapX: round(gapX), gapY: round(gapY),
    margin: { left: round(Math.max(0, cx[0])), top: round(Math.max(0, cy[0])), right: round(Math.max(0, 1 - right)), bottom: round(Math.max(0, 1 - bottom)) },
  };
  return { spec, cells };
}
/** Ratios shown against the smallest track (1, 2, 1), to 4 digits. */
const unit = (a: number[]) => a.map((v) => round(v / Math.min(...a)));
const round = (v: number) => Math.round(v * 1e4) / 1e4;

/** A ratio list as the popup shows and reads it ("1, 2, 1"); null when it is not `n` positive numbers. */
export function parseRatios(text: string, n: number): number[] | null {
  const parts = text.split(/[\s,;:]+/).filter(Boolean).map(Number);
  return parts.length === n && parts.every((v) => Number.isFinite(v) && v > 0) ? parts : null;
}
