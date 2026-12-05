// The untrusted-boundary sanitizer of lib/plotsnapshot.ts, moved verbatim (bundle diet slice 40): only
// the plot-window restore calls it, from a lazy chunk. Importers name this module directly.
import { decodeCell, FILLER_CELL } from "./nonFiniteCells";
import type { ColorScatterSpec } from "./colorscatter";
import type { FrozenPlotBundle } from "./plotsnapshot";
import type { PlotPayload, PlotSeriesSpec } from "./plotdata";
import type { SeriesStyle } from "./types";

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
              ...(spec.scale ? { scale: spec.scale as ColorScatterSpec["scale"] } : {}), // wave 53: the series' own colour scale, checked by the lazy window (`colorScale.thawScales`)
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
