// Snapshot-as-window (MULTI_PLOT_PLAN Tier 3 item 11): freeze the focused
// window's CURRENT composed display payload into a static "compare" window —
// the ⎘ raster-snapshot tool's natural upgrade, following the FigureDoc
// frozen-data precedent (lib/figuredoc.ts). Two halves live here:
//
// 1. The LIVE seam: `PlotStage` publishes its composed display bundle
//    (payload + the per-series style/label/error/hidden mappings — exactly
//    the slice of `usePlotPayload`'s output that `PlotViewport` renders) into
//    a module-scope ref on every change. An imperative write, NOT store
//    state, so publishing causes zero re-renders/store churn; the "Snapshot
//    to New Window" command reads it back at trigger time.
//
// 2. The FROZEN bundle: `freezePlotSnapshot` deep-copies the live bundle
//    into its in-memory at-rest shape (`Map` error bars → entries;
//    `undefined` array holes → null). The workspace persistence seam applies
//    the BUG-017 numeric codec at the `.dwk` JSON boundary, and
//    `sanitizeFrozenBundle` decodes/validates it on read. The `thaw*` helpers
//    convert back to the render-side shapes `PlotViewport` expects.
//
// Pure lib module — no store import (the command layer in
// `components/windows/useWindowCommands.ts` wires the two ends together).

import type { ColorScatterSpec } from "./colorscatter";
import { decodeCell, FILLER_CELL } from "./nonFiniteCells";
import { plainColumn } from "./plotColumnOps";
import type { PlotPayload, PlotSeriesSpec } from "./plotdata";
import type { SeriesStyle } from "./types";

export const mapNullish = <T, U>(list: readonly T[] | null | undefined, fallback: U) =>
  list ? list.map((item) => item ?? fallback) : fallback;

/** The focused plot's live composed display bundle — field-for-field the
 *  slice of `usePlotPayload`'s result that `PlotViewport` renders from, with one
 *  documented exception: `styleList` below. */
export interface LivePlotSnapshot {
  payload: PlotPayload;
  /** `usePlotPayload`'s style list with the P3.3 auto dash/marker cycle already
   *  RESOLVED into it (`Stage/useLiveSnapshotPublish.ts` applies
   *  `resolveSeriesStyle` before publishing). Frozen means frozen: a snapshot
   *  window passes no cycle and must not re-derive one, or a plot snapshotted
   *  while the preference was on would turn solid the moment it was turned off.
   *  With the preference off the resolver is the identity and this is the
   *  caller's own array, unchanged. */
  styleList: (SeriesStyle | undefined)[] | undefined;
  labelList: (string | undefined)[] | undefined;
  errorBars: Map<number, (number | null)[]>;
  /** Dataset-channel index per plotted display-series — needed to resolve a
   *  fill `{vs: channel}` band the same way the live plot does (MAIN #13). */
  plotted: number[];
  /** Colour-mapped-scatter specs (MAIN #14) — without these, a frozen
   *  `colorBy` series would draw nothing at all (its native points are
   *  hidden and nothing would supply the plugin's per-point colours). */
  colorByColumns: Map<number, ColorScatterSpec>;
  hidden: boolean[] | undefined;
}

/** The JSON-safe at-rest form carried on a `kind:"snapshot"` window record
 *  (`PlotWindow.snapshot`): `Map` → entry pairs, `undefined` → null (JSON
 *  drops/rewrites `undefined`, so the round-trip must never rely on it). */
export interface FrozenPlotBundle {
  payload: PlotPayload;
  styleList: (SeriesStyle | null)[] | null;
  labelList: (string | null)[] | null;
  errorBars: [number, (number | null)[]][];
  plotted: number[];
  colorByColumns: [number, ColorScatterSpec][];
  hidden: boolean[] | null;
}

/** A frozen colour scale: stops of three bytes each, a finite range; anything else reads as absent (the older colormap rule). */
const validScale = (v: unknown): v is NonNullable<ColorScatterSpec["scale"]> => {
  const s = v as ColorScatterSpec["scale"];
  return typeof s === "object" && s !== null && Array.isArray(s.stops) && s.stops.length >= 2 && s.stops.every((c) => Array.isArray(c) && c.length === 3 && c.every((n) => typeof n === "number")) && Number.isFinite(s.lo) && Number.isFinite(s.hi) && typeof s.css === "string";
};

// ── The live seam (written by PlotStage, read by the snapshot command) ──────

let _live: LivePlotSnapshot | null = null;
let _altMode = false;

/** Publish (or clear, with null) the focused plot's current composed display
 *  bundle. Called from a `PlotStage` effect — the ONLY writer. `altMode` says
 *  the bundle is null BECAUSE an alternate render mode (polar, stats, stacked,
 *  faceted, broken-axis) is on screen, so the snapshot command can say why it
 *  did nothing instead of failing silently. */
export function publishLivePlotSnapshot(s: LivePlotSnapshot | null, altMode = false): void {
  _live = s;
  _altMode = s === null && altMode;
}

/** True while an alternate render mode is showing — the frozen-XY snapshot
 *  kind cannot represent those multi-panel / non-XY canvases. */
export function livePlotSnapshotAltMode(): boolean {
  return _altMode;
}

/** The bundle currently on screen, or null when no live XY plot is showing
 *  (no dataset, an alternate render mode, or the Plot tab isn't mounted). */
export function readLivePlotSnapshot(): LivePlotSnapshot | null {
  return _live;
}

// ── Freeze / thaw ───────────────────────────────────────────────────────────

/** Deep-copy the live bundle into its JSON-safe frozen form. Fresh arrays and
 *  objects throughout — frozen means frozen: nothing the live pipeline later
 *  does to its own arrays can reach back into a snapshot window's record. */
export function freezePlotSnapshot(s: LivePlotSnapshot): FrozenPlotBundle {
  return structuredClone({
    ...s,
    // A typed (Float64Array) column would serialize as an object: copy it plain.
    payload: { ...s.payload, data: s.payload.data.map(plainColumn) as PlotPayload["data"] },
    styleList: mapNullish(s.styleList, null),
    labelList: mapNullish(s.labelList, null),
    errorBars: [...s.errorBars],
    colorByColumns: [...s.colorByColumns],
    hidden: s.hidden ?? null,
  });
}

// ── Untrusted-boundary sanitizer (called by lib/plotview's
//    sanitizePlotWindows for kind:"snapshot" entries) ────────────────────────

function persistedCell(v: unknown): number | null {
  return decodeCell(v) ?? null;
}

/** A payload column's cell. A gapped or thinned payload (lib/plotUngap, a
 *  display preview) holds `undefined` between its real values: uPlot draws
 *  ACROSS it, where a `null` breaks the line. `encodePersistedCells` writes it
 *  as the string "undefined" (`FILLER_CELL`), so it must read back as
 *  `undefined`, never as the `null` a real gap decodes to. */
function persistedColumnCell(v: unknown): number | null {
  return v === FILLER_CELL ? (undefined as unknown as null) : persistedCell(v);
}

/** Validate a persisted frozen bundle. Returns null when the core payload is
 *  malformed (a snapshot window IS its at-rest payload — with nothing live to
 *  fall back to, the whole window entry is dropped by the caller); optional
 *  decorations (styles/labels/error bars/hidden) degrade to null/empty
 *  instead. Never throws. */
export function sanitizeFrozenBundle(v: unknown): FrozenPlotBundle | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.payload !== "object" || o.payload === null) return null;
  const p = o.payload as Record<string, unknown>;
  if (!Array.isArray(p.data) || !p.data.every((col) => Array.isArray(col))) return null;
  if (!Array.isArray(p.series)) return null;
  // The payload contract: data = [x, ...one column per series].
  if (p.data.length !== p.series.length + 1) return null;
  const series: PlotSeriesSpec[] = [];
  for (const sp of p.series) {
    if (typeof sp !== "object" || sp === null) return null;
    const so = sp as Record<string, unknown>;
    if (typeof so.label !== "string") return null;
    series.push({
      label: so.label,
      unit: typeof so.unit === "string" ? so.unit : "",
      ...(so.kind === "line" || so.kind === "points" ? { kind: so.kind } : {}),
      ...(typeof so.axis === "number" ? { axis: so.axis } : {}),
      ...(typeof so.muted === "boolean" ? { muted: so.muted } : {}),
      ...(typeof so.selected === "boolean" ? { selected: so.selected } : {}),
    });
  }
  const data = (p.data as unknown[][]).map((col) => col.map(persistedColumnCell));
  const xCategories = Array.isArray(p.xCategories)
    ? p.xCategories.filter((s): s is string => typeof s === "string")
    : undefined;
  const errorBars: [number, (number | null)[]][] = [];
  if (Array.isArray(o.errorBars)) {
    for (const e of o.errorBars) {
      if (Array.isArray(e) && e.length === 2 && typeof e[0] === "number" && Array.isArray(e[1])) {
        errorBars.push([e[0], (e[1] as unknown[]).map(persistedCell)]);
      }
    }
  }
  const plotted = Array.isArray(o.plotted)
    ? o.plotted.filter((n): n is number => typeof n === "number")
    : [];
  const colorByColumns: [number, ColorScatterSpec][] = [];
  if (Array.isArray(o.colorByColumns)) {
    for (const e of o.colorByColumns) {
      if (
        Array.isArray(e) &&
        e.length === 2 &&
        typeof e[0] === "number" &&
        typeof e[1] === "object" &&
        e[1] !== null
      ) {
        const spec = e[1] as Record<string, unknown>;
        if (
          Array.isArray(spec.z) &&
          typeof spec.channel === "number" &&
          typeof spec.colormap === "string" &&
          typeof spec.lo === "number" &&
          typeof spec.hi === "number"
        ) {
          colorByColumns.push([
            e[0],
            {
              channel: spec.channel,
              colormap: spec.colormap as ColorScatterSpec["colormap"],
              lo: spec.lo,
              hi: spec.hi,
              z: (spec.z as unknown[]).map(persistedCell),
              ...(spec.flat === true && Array.isArray(spec.fills) ? { flat: true } : {}),
              ...(validScale(spec.scale) ? { scale: spec.scale } : {}), // wave 53: the series' own colour scale (`lib/colorScale.ts`)
              ...(["fills", "shapes"] as const).reduce((o2, k) => (Array.isArray(spec[k]) ? { ...o2, [k]: (spec[k] as unknown[]).map((c) => (typeof c === "string" ? c : null)) } : o2), {}), // G24 row states
            },
          ]);
        }
      }
    }
  }
  return {
    payload: {
      data: data as PlotPayload["data"],
      series,
      xLabel: typeof p.xLabel === "string" ? p.xLabel : "x",
      xUnit: typeof p.xUnit === "string" ? p.xUnit : "",
      ...(xCategories ? { xCategories } : {}),
      ...(xCategories && typeof p.xCategoryBase === "number" ? { xCategoryBase: p.xCategoryBase } : {}),
      // Waterfall X block layout and the server-decimated flag: both change
      // how the frozen columns render (x autoscale, loop drawing, re-decimation).
      ...(Number.isInteger(p.blockRows) && (p.blockRows as number) > 0 ? { blockRows: p.blockRows as number } : {}),
      ...(p.decimated === true ? { decimated: true } : {}),
    },
    // Structural passthrough for the style objects themselves — the same
    // cast-not-deep-validate precedent sanitizeView uses for seriesStyles.
    styleList: Array.isArray(o.styleList)
      ? o.styleList.map((st) => (typeof st === "object" && st !== null ? (st as SeriesStyle) : null))
      : null,
    labelList: Array.isArray(o.labelList)
      ? o.labelList.map((l) => (typeof l === "string" ? l : null))
      : null,
    errorBars,
    plotted,
    colorByColumns,
    hidden: Array.isArray(o.hidden) ? o.hidden.map((h) => h === true) : null,
  };
}

// `thawList`, `thawEntries` live in ./plotsnapshotThaw.ts: no eager module uses them.
export * from "./plotsnapshotThaw";
