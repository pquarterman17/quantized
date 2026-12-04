// Bridge a DataStruct's 3 scattered channels (x, y, z) to a regular heatmap
// grid — the backend `/api/plot/map` fetch + its pure client-side
// nearest-point regrid offline fallback (same pattern as plotdata.ts), plus
// the RSM axis-key helpers. Split out of `lib/mapdata.ts` (2026-08-23, C2
// bundle pass — see `frontend/scripts/check-bundle-size.mjs`'s header for the
// ratchet this split feeds): `lib/mapdata.ts` keeps only `is2DMap`/
// `canRenderMap`, the two capability checks `lib/quickPlot.ts`/
// `lib/plotSelectedTogether.ts`/`lib/stagetab.ts`/`components/Stage/Stage.tsx`
// need EAGERLY (import-time routing to the Map tab, and whether the tab
// exists at all) — every other export here (the actual map DATA fetch/regrid
// + the RSM angular/reciprocal-space axis toggle) is reached only from
// `MapStage`/`useMapRoi`/`useMapSectorWedge`/the ROI-cuts workshop, all
// already behind `MapStage`'s own `lazy()` boundary, never eager. Co-locating
// them in one file was dragging the whole fetch/regrid implementation (plus
// its own `lib/api` dependency) into the eager graph purely by file
// co-location — the same mechanism R8's `lib/api.ts`/primitives-barrel passes
// already fixed elsewhere. Verified before moving: neither `is2DMap` nor
// `canRenderMap` calls anything below internally, and every real (non-test)
// importer of what moved is lazy.

import { maxOf, minOf } from "./arrayExtent";
import { mapSeries } from "./api";
import { repeats } from "./mapGate";
import { gridRequestFields, type MapGridOpts } from "./mapGridOpts";
import type { DataStruct, MapResponse } from "./types";

// RSM_CUTS_PLAN item 16: regridNearest is documented O(nx·ny·N) brute force
// (see its doc below) -- the small fallback grid is the ONLY thing bounding
// that cost, so naively honouring a user's `mapRes` here would be a NEW
// freeze, not a fix. 200×200 over m3learning_rsm.xrdml's 465,885 points is
// ~1.9e10 operations in single-threaded JS -- a hard tab freeze strictly
// worse than the 19s backend "natural" bug this item fixes. 120 keeps the
// fallback usable (matches the coarsest backend resolution preset, see
// Inspector/MapCard.tsx's RESOLUTIONS) while still respecting a LOWER
// `mapRes` request (a user who explicitly picked 100 gets 100, not 120).
const OFFLINE_FALLBACK_MAX_RES = 120;

/** Present only when `fetchMap` degraded to the client-side regrid (backend
 *  unreachable) -- names the resolution actually used so the caller can
 *  announce the degradation instead of silently swapping in a coarser grid
 *  (RSM_CUTS_PLAN item 16). Never set on an aborted request -- an abort is
 *  intentional (a superseded fetch), not a failure worth surfacing. */
export interface MapFallback {
  reason: string;
  nx: number;
  ny: number;
}

export interface MapPayload {
  xAxis: number[];
  yAxis: number[];
  /** Row-major `[ny][nx]`; null = no value (NaN / outside the data hull). */
  zGrid: (number | null)[][];
  xLabel: string;
  xUnit: string;
  yLabel: string;
  yUnit: string;
  zLabel: string;
  zUnit: string;
  zMin: number | null;
  zMax: number | null;
  /** Set when this payload came from the offline client regrid, not the
   *  backend -- see `MapFallback`. */
  fallback?: MapFallback;
  /** Backend: the source points were scattered (not gridded) and interpolated. */
  interpolated?: { nPoints: number };
  /** An imported Origin page's axis ends, tick steps and notes (`lib/mapPageView.ts`); absent = the data's own. */
  /** The colour bar's saved look (`lib/mapLook.ts`); absent = the legacy bar on the right. */
  bar?: import("./mapLook").ResolvedBar;
  page?: { frame: [number, number, number, number] | null; steps: [number | null, number | null]; notes: { x: number; y: number; text: string }[] };
}

/** Resolve a channel index from an int index or a label string. */
function resolveKey(ds: DataStruct, key: number | string): number {
  return typeof key === "number" ? key : ds.labels.indexOf(key);
}

function column(ds: DataStruct, idx: number): number[] {
  return ds.values.map((row) => row[idx]);
}

function linspace(lo: number, hi: number, n: number): number[] {
  if (n <= 1) return [lo];
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) out[i] = lo + ((hi - lo) * i) / (n - 1);
  return out;
}

function nearestIndex(axis: number[], v: number): number {
  // axis is monotonic-increasing & regular; round to the nearest cell.
  const lo = axis[0];
  const hi = axis[axis.length - 1];
  if (hi === lo) return 0;
  const f = ((v - lo) / (hi - lo)) * (axis.length - 1);
  return Math.max(0, Math.min(axis.length - 1, Math.round(f)));
}

/** Pure client-side nearest-point regrid: each grid cell takes the z of the
 *  scattered point that lands nearest it (cells no point maps onto stay null).
 *  O(nx·ny·N) brute force — bounded by the small fallback grid; the backend
 *  path does the real scipy interpolation. */
export function regridNearest(
  x: number[],
  y: number[],
  z: number[],
  nx: number,
  ny: number,
): { xAxis: number[]; yAxis: number[]; zGrid: (number | null)[][] } {
  const finite = (v: number) => Number.isFinite(v);
  const xs = x.filter((_, i) => finite(x[i]) && finite(y[i]) && finite(z[i]));
  const ys = y.filter((_, i) => finite(x[i]) && finite(y[i]) && finite(z[i]));
  const zs = z.filter((_, i) => finite(x[i]) && finite(y[i]) && finite(z[i]));
  if (xs.length === 0) {
    return { xAxis: [0], yAxis: [0], zGrid: [[null]] };
  }
  const xAxis = linspace(minOf(xs), maxOf(xs), nx);
  const yAxis = linspace(minOf(ys), maxOf(ys), ny);
  const zGrid: (number | null)[][] = Array.from({ length: ny }, () =>
    new Array<number | null>(nx).fill(null),
  );
  // Accumulate each scattered point into its nearest cell (mean if several land
  // in the same cell), so a cell reflects the data there rather than the last write.
  const sum = Array.from({ length: ny }, () => new Array<number>(nx).fill(0));
  const cnt = Array.from({ length: ny }, () => new Array<number>(nx).fill(0));
  for (let k = 0; k < xs.length; k++) {
    const i = nearestIndex(xAxis, xs[k]);
    const j = nearestIndex(yAxis, ys[k]);
    sum[j][i] += zs[k];
    cnt[j][i] += 1;
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      if (cnt[j][i] > 0) zGrid[j][i] = sum[j][i] / cnt[j][i];
    }
  }
  return { xAxis, yAxis, zGrid };
}

function finiteExtent(grid: (number | null)[][]): { min: number | null; max: number | null } {
  let lo = Infinity;
  let hi = -Infinity;
  for (const row of grid) {
    for (const v of row) {
      if (v != null && Number.isFinite(v)) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
  }
  return lo <= hi ? { min: lo, max: hi } : { min: null, max: null };
}

/** The on-screen badge and the export footnote: one wording for both. */
export const interpolatedNote = (nPoints: number): string => `Interpolated onto a regular grid from ${nPoints} points`;

/** `/api/plot/map` also reports whether the points were interpolated. */
type MapResponseEx = MapResponse & { interpolated?: boolean; n_points?: number };

function fromResponse(r: MapResponseEx): MapPayload {
  return {
    xAxis: r.x_axis,
    yAxis: r.y_axis,
    zGrid: r.z_grid,
    xLabel: r.x.label,
    xUnit: r.x.unit,
    yLabel: r.y.label,
    yUnit: r.y.unit,
    zLabel: r.z.label,
    zUnit: r.z.unit,
    zMin: r.z.min,
    zMax: r.z.max,
    ...(r.interpolated ? { interpolated: { nPoints: r.n_points ?? 0 } } : {}),
  };
}

/** Build a heatmap grid from a DataStruct's chosen x/y/z channels via the client
 *  regrid (the offline fallback / test path). */
export function buildMapColumns(
  ds: DataStruct,
  xKey: number | string,
  yKey: number | string,
  zKey: number | string,
  nx = 60,
  ny = 60,
): MapPayload {
  const xi = resolveKey(ds, xKey);
  const yi = resolveKey(ds, yKey);
  const zi = resolveKey(ds, zKey);
  const { xAxis, yAxis, zGrid } = regridNearest(column(ds, xi), column(ds, yi), column(ds, zi), nx, ny);
  const { min, max } = finiteExtent(zGrid);
  return {
    xAxis,
    yAxis,
    zGrid,
    xLabel: ds.labels[xi] ?? "x",
    xUnit: ds.units[xi] ?? "",
    yLabel: ds.labels[yi] ?? "y",
    yUnit: ds.units[yi] ?? "",
    zLabel: ds.labels[zi] ?? "z",
    zUnit: ds.units[zi] ?? "",
    zMin: min,
    zMax: max,
  };
}

/** True when a dataset exposes reciprocal-space columns (an RSM from XRDML). */
export function hasQSpace(labels: string[]): boolean {
  return labels.includes("Qx") && labels.includes("Qz");
}

/** x/y/z channel indices for the RSM angular vs reciprocal-space axes toggle.
 *  ``"q"`` -> (Qx, Qz, Intensity); ``"angular"`` -> (2Theta, axis1, Intensity).
 *  Returns null when the needed columns are absent. */
export function rsmAxisKeys(
  labels: string[],
  axis1Name: string,
  space: "angular" | "q",
): [number, number, number] | null {
  const z = labels.indexOf("Intensity");
  if (z < 0) return null;
  if (space === "q") {
    const qx = labels.indexOf("Qx");
    const qz = labels.indexOf("Qz");
    return qx < 0 || qz < 0 ? null : [qx, qz, z];
  }
  const tt = labels.indexOf("2Theta");
  const a1 = labels.indexOf(axis1Name);
  return tt < 0 || a1 < 0 ? null : [tt, a1, z];
}

/** Fetch a heatmap grid from the backend; fall back to client regrid offline.
 *  `signal` (RSM_CUTS_PLAN item 16) lets a caller abort a superseded request
 *  -- an abort propagates as a rejection (mirrors `plotdata.ts::fetchPlot`)
 *  rather than degrading to the offline grid, which would otherwise paint a
 *  stale/wrong map over whatever the newer, still-in-flight request will
 *  supply. Any OTHER failure (backend genuinely unreachable) degrades to
 *  `buildMapColumns`, capped at `OFFLINE_FALLBACK_MAX_RES` regardless of the
 *  requested `opts.nx`/`opts.ny` (see that constant), with `fallback` set on
 *  the result so the caller can tell the difference -- this function is
 *  pure-ish (no store import), so it reports the degradation in its return
 *  value instead of dispatching a status message itself. */
export async function fetchMap(
  ds: DataStruct,
  xKey: number | string,
  yKey: number | string,
  zKey: number | string,
  opts: { method?: string; nx?: number; ny?: number; grid?: MapGridOpts } = {},
  signal?: AbortSignal,
): Promise<MapPayload> {
  try {
    const r = await mapSeries(
      {
        dataset: ds,
        x_key: xKey,
        y_key: yKey,
        z_key: zKey,
        method: opts.method,
        nx: opts.nx,
        ny: opts.ny,
        ...(opts.grid && opts.method ? gridRequestFields(opts.method, opts.grid) : {}),
      },
      signal,
    );
    return fromResponse(r);
  } catch (err) {
    if (signal?.aborted) throw err;
    // 422 = the backend is up and REFUSED these columns (constant axis, no
    // row with finite x, y and z): an offline grid of the same data would
    // only hide why. The caller shows the backend's message instead.
    if ((err as { status?: unknown } | null)?.status === 422) throw err;
    // Honour a LOWER requested resolution as-is (buildMapColumns's own 60
    // default applies when unset); only clamp DOWN past the freeze-risk cap.
    const nx = opts.nx != null ? Math.min(opts.nx, OFFLINE_FALLBACK_MAX_RES) : undefined;
    const ny = opts.ny != null ? Math.min(opts.ny, OFFLINE_FALLBACK_MAX_RES) : undefined;
    const payload = buildMapColumns(ds, xKey, yKey, zKey, nx, ny);
    return {
      ...payload,
      fallback: {
        reason: "backend unavailable",
        nx: payload.xAxis.length,
        ny: payload.yAxis.length,
      },
    };
  }
}

// ── Figures-audit #13: the map's column set and default picks (lazy: only
// MapStage reads them; the eager tab gate is mapdata.ts's canRenderMap). ──

/** The columns a map may pick from (figures-audit #13). A parser-flagged 2-D
 *  map (`is2D`) keeps its own channels -- its ROI/cut tooling indexes them.
 *  Every other dataset gets its FILE'S FIRST COLUMN back as channel 0: a
 *  plain long-form `X,Y,Z` CSV stores X as the axis (`time`), not as a
 *  channel, so without this its map could never use X -- and a 3-column
 *  file looked like it had only two. Pure; the result is cached per
 *  DataStruct so a re-render never re-allocates it. */
const withAxisCache = new WeakMap<DataStruct, DataStruct>();
export function mapColumns(ds: DataStruct): DataStruct {
  if (ds.metadata["is2D"] === true) return ds;
  const hit = withAxisCache.get(ds);
  if (hit) return hit;
  const meta = ds.metadata;
  // The same x-label rule the line plot uses (`plotdata.ts`).
  const xLabel = String(meta["x_column_long"] || meta["x_column_name"] || "X (first column)");
  const xUnit = typeof meta["x_column_unit"] === "string" ? meta["x_column_unit"] : "";
  const out: DataStruct = {
    ...ds,
    labels: [xLabel, ...ds.labels],
    units: [xUnit, ...ds.units],
    values: ds.values.map((row, i) => [ds.time[i], ...row]),
  };
  withAxisCache.set(ds, out);
  return out;
}

/** The map's starting X/Y/Z picks among `mapColumns(ds)` (figures-audit
 *  #13): the first two columns that repeat like grid axes become X and Y,
 * 
 *  the first column after them Z -- so `i,X,Y,Z` (a row-index first column)
 *  maps X/Y/Z, not i/X/Y. A parser 2-D map, or data with no two grid-like
 *  columns, keeps the plain first three. The user can re-pick any of them in
 *  the map toolbar. */
export function defaultMapKeys(ds: DataStruct): [number, number, number] {
  const cols = mapColumns(ds);
  const n = cols.labels.length;
  const fallback: [number, number, number] = [0, Math.min(1, n - 1), Math.min(2, Math.max(0, n - 1))];
  if (ds.metadata["is2D"] === true) return fallback;
  const grid: number[] = [];
  for (let c = 0; c < n && grid.length < 2; c++) {
    if (repeats(cols.values.map((row) => row[c]))) grid.push(c);
  }
  if (grid.length < 2) return fallback;
  // Z: the first column after the two axes (the long-form X,Y,Z order), else any other.
  const others = Array.from({ length: n }, (_, c) => c).filter((c) => !grid.includes(c));
  const z = others.find((c) => c > grid[1]) ?? others[0];
  return z === undefined ? fallback : [grid[0], grid[1], z];
}
