// Bridge a DataStruct to uPlot AlignedData. Primary path hits the backend
// /api/plot/series route; a pure client-side builder is the offline fallback
// (and what the unit tests exercise).

import type uPlot from "uplot";

import { plotSeries } from "./api";
import { xTimeFlags, yTimeFlags } from "./plotXTime";
import { catLevels } from "./catLevels";
import { withHostedY } from "./hostedOwnY";
import { originCategoryX } from "./categoricalTicks";
import { isCategorical } from "./modeling";
import { peakOverlayEmpty } from "./peakOverlayEmpty";
import { isChannelIndex, mapColumn } from "./plotColumnOps";
import { maskExcludedPayload } from "./plotMask";
export { maskExcludedPayload } from "./plotMask"; // its home moved to ./plotMask (module-size pin)
export { rowsInXRange } from "./plotColumnOps"; // its home moved to ./plotColumnOps (module-size pin)
import type { BaselineOverlay, ChannelRole, DataStruct, Dataset, DenseFit, FitOverlay, ModelingType, PeakOverlay, PlotSeriesResponse } from "./types";
import { waterfallApplies, waterfallStep } from "./waterfallOffset";

export interface PlotSeriesSpec {
  label: string;
  unit: string;
  axisLabel?: string; // the name an auto axis title uses when `label` adds a split suffix (encoded series)
  /** "points" renders markers only (peak overlay); default is a line. */
  kind?: "line" | "points";
  axis?: number; // 0 = primary (left) Y axis, 1 = secondary (right) — the dual-Y feature
  /** De-emphasized rendering (faint stroke, hollow markers) — the "grey" mode
   *  companion series showing excluded/filtered points (#50/#53). */
  muted?: boolean;
  /** Emphasized rendering (accent, filled larger markers) — the companion series
   *  highlighting rows in the current selection brush (#50 selection). */
  selected?: boolean;
  /** Edge of a fit band (FitOverlay.band): the curve is `band` series back;
   *  an odd value is a lower edge, shaded up to the next series. */
  band?: number;
  /** A joint peak fit's peak / baseline curve (a `part` entry of FitOverlay.band, lib/fitBandOverlay.ts): `part` series back is its fit curve. */
  part?: number;
  /** ... and this one is the fit's fitted baseline, not a peak. */
  partBase?: boolean;
  /** Legend text when it is not the label ("" = no legend row); a fit band's
   *  one entry (lib/fitBandOverlay.ts). */
  legend?: string;
  /** An analysis overlay (fit, baseline, peaks, dy/dx), not a data curve:
   *  it never names the Y axis (lib/sharedAxisTitle.ts's `drawnOnAxis`). */
  overlay?: boolean;
  /** This overlay series' curve also exists on a dense grid (lib/fitDense.ts; `edge` -1 = the curve, k = the overlay's k-th band entry). */
  dense?: { of: DenseFit; edge: number };
  fit?: boolean; preview?: boolean; // fit: the Curve Fit panel's own curve (FitOverlay.curveFit, lib/fitOverlayStyle.ts); preview: its dotted initial guess (lib/fitPreviewCurve.ts), never a fit
}

export interface PlotPayload {
  data: uPlot.AlignedData;
  series: PlotSeriesSpec[];
  xLabel: string;
  xUnit: string; yTitle?: string; // yTitle: an all-histogram plot's Y title (`histSeries.histTitles`), used while none is typed
  /** Categorical x-axis (gap #20): when present, `data[0]` holds ORDINAL
   *  positions (0, 1, 2, …) rather than raw channel values, and
   *  `xCategories[i]` is the tick label for position `i`. Optional and
   *  additive — every existing consumer that doesn't know about it just
   *  keeps treating `data[0]` as plain numeric x, which is still correct
   *  (an ordinal position IS a number). Built by `lib/barlayout.ts`'s
   *  category-chart payloads; absent (undefined) for every ordinary
   *  numeric plot. */
  xCategories?: string[];
  /** The left Y axis shows these levels (`categoricalYPayload`): its values are positions 0, 1, 2 ... */
  yCategories?: string[];
  /** The sheet and the columns the axes show, for tick labels taken from a column (`AxisFormat.labelFrom`, lib/labelColumn.ts). */
  labelSrc?: { data: DataStruct; x: number; y?: number };
  /** Position of `xCategories[0]` (default 0; 1 for an Origin text X, whose
   *  category index is 1-based — `originCategoryX`). */
  xCategoryBase?: number;
  /** P3.4: true when this payload was already min/max-bucket decimated by
   *  the server (its row set is a REDUCED, non-prefix subset of the dataset's
   *  full rows — see routes/plot.py + calc/decimate.py). Never set by the
   *  offline fallback (`buildColumns`), which always returns every row.
   *  Two consumers key off it: PlotViewport skips its own client-side
   *  re-decimation when true (the server already met the draw contract, and
   *  re-bucketing an already-bucketed set would just discard picked extrema
   *  for no gain); `alignOverlayY` below refuses to append a full-length
   *  overlay column onto a decimated base rather than silently mis-slicing
   *  it as if it were a simple prefix trim. */
  decimated?: boolean;
  /** P3.4 zoom-refetch residual: the X window this payload was filtered to
   *  (echoed back from routes/plot.py), or null/absent when it covers the
   *  whole dataset. Set by `fromResponse` when the backend echoes one back;
   *  `usePlotPayload.ts`'s windowed re-fetch effect is the single producer of
   *  a request that sets this. */
  window?: [number, number] | null;
  /** The x column is timestamps (epoch seconds, `metadata.time_is_datetime`) / `"clock"` a time of day (seconds since
   *  midnight, `metadata.time_is_clock`): an `auto` X format draws dates / a clock (`axisFormat.dateAwareXFmt`, audit #7). */
  xIsDate?: boolean | "clock" | "date";
  /** The X column's own display pattern (a closed list, lib/columnTimeKinds.ts) when the user chose one: its ticks read in it (lib/timeTickLabels.ts). */
  xTimePattern?: string;
  /** The same for the left Y axis, when every curve on it is a column of one date or time kind (`lib/plotXTime.ts`). */
  yIsDate?: boolean | "clock" | "date";
  yTimePattern?: string;
  /** The same for Y2 and Y3+, by axis number (2 = Y2): the axes whose curves are all one date or time kind (`lib/plotXTime.ts`). */
  yTimes?: Record<number, { is: true | "date" | "clock"; pattern?: string }>;
  blockRows?: number; xStep?: number; // waterfall X offset: rows per x block, block b slid by b·xStep (lib/waterfallX.ts)
  yShift?: number[]; // per data column, the waterfall stagger added for display; the cursor readout takes it back off
  rowWindow?: boolean; // hidden rows outside PlotView.rowRange (lib/plotRowWindow.ts): the export holds only the window, so its x is unpadded when ascending
  rowIds?: number[]; // a reduced (decimated/windowed) payload: row i is dataset row rowIds[i] (lib/plotRowMap.ts)
}

/** Pure client-side column packing — the offline mirror of /api/plot/series.
 *  `xKey` (a value-channel index, null = ds.time) chooses the x-axis source;
 *  `yChannels` is the explicit list of channels to plot (null = all channels
 *  except the x one). `y2Keys` (channel indices) tags those series with axis 1
 *  for the offline dual-Y path. */
export function buildColumns(
  ds: DataStruct,
  y2Keys: number[] | null = null,
  xKey: number | null = null,
  yChannels: number[] | null = null,
  columnProps?: Dataset["columnProps"], // the user's Format choices: a date column reads as one
): PlotPayload {
  const xSrc = xKey == null ? ds.time : ds.values.map((row) => row[xKey]);
  const x = xSrc.map((v) => (Number.isFinite(v) ? v : null));
  const channels = yChannels ?? defaultDenseChannels(ds, xKey);
  const y2 = new Set(y2Keys ?? []);
  const cols: (number | null)[][] = [x];
  for (const c of channels) {
    cols.push(ds.values.map((row) => (Number.isFinite(row[c]) ? row[c] : null)));
  }
  return withHostedY({
    data: cols as uPlot.AlignedData,
    series: channels.map((c) => ({ label: ds.labels[c], unit: ds.units[c] ?? "", axis: y2.has(c) ? 1 : 0 })),
    // Prefer the Origin long name ("Theta") over the raw column letter ("A")
    // for the x-axis, matching what Origin shows; fall back to the letter.
    xLabel:
      xKey == null
        ? String(ds.metadata?.["x_column_long"] || ds.metadata?.["x_column_name"] || "x")
        : (ds.labels[xKey] ?? "x"),
    xUnit: xKey == null ? String(ds.metadata?.["x_column_unit"] ?? "") : (ds.units[xKey] ?? ""),
    ...xTimeFlags(ds, xKey, columnProps),
    ...yTimeFlags(ds, yChannels, y2Keys, columnProps),
  }, ds, channels);
}


/** The xCategories PRODUCER (gap #20 residual): the field and its consumer
 *  (`lib/uplotOpts.ts`'s `categoricalTickFormatter`) already existed; nothing
 *  populated it for the main uPlot path. When `xKey` is a real value channel
 *  (not the time axis — time is never categorical) whose modeling type reads
 *  as categorical (nominal/ordinal — the caller supplies it, typically
 *  `lib/modeling.ts`'s `channelModelingType(dataset, xKey)` so the dataset's
 *  own `.channelTypes` override is honored), remaps `data[0]` from raw
 *  channel values to ORDINAL positions (0, 1, 2, …) and sets `xCategories`
 *  to the resolved level labels (`lib/barlayout.ts`'s `resolveCategoryLabels`
 *  — an Origin text-label column when one consistently covers every level,
 *  else formatted numeric levels). A passthrough no-op for a continuous
 *  channel, the time axis, or a channel with no finite levels at all — every
 *  existing PlotPayload consumer already treats `xCategories` as optional
 *  (see the "xCategories (gap #20 contract)" tests), so this is additive. */
export function categoricalXPayload(
  payload: PlotPayload,
  data: DataStruct,
  xKey: number | null,
  modelingType: ModelingType,
): PlotPayload {
  if (xKey == null) {
    const o = originCategoryX(payload, data, xKey);
    if (o !== payload || !isCategorical(modelingType)) return o; // a picked Category on the sheet's own X goes on below
  } else if (!isCategorical(modelingType)) return payload;
  const cat = catLevels(data, [xKey ?? -1], true);
  if (!cat) return payload;
  const { levels, labels } = cat;
  const position = new Map(levels.map((lvl, i) => [lvl, i]));
  const [x, ...ys] = payload.data as (number | null)[][];
  const ordinal = mapColumn(x, (v) => (v == null ? null : (position.get(v) ?? null)));
  return { ...payload, data: [ordinal, ...ys] as uPlot.AlignedData, xCategories: labels };
}

/** The same for the left Y axis (P6): its curves' values become ordinal positions and `yCategories` names them. A text column
 *  is a category axis by itself; a numeric one only when the user picked Category (`forced`). */
export function categoricalYPayload(payload: PlotPayload, data: DataStruct, channels: readonly number[], y2: readonly number[] | null | undefined, forced: boolean): PlotPayload {
  const own = channels.filter((c) => !y2?.includes(c));
  const cat = payload.series.length === channels.length ? catLevels(data, own, forced) : null;
  if (!cat) return payload;
  const position = new Map(cat.levels.map((lvl, i) => [lvl, i]));
  const cols = (payload.data as (number | null)[][]).map((col, i) => (i && payload.series[i - 1].axis === 0 ? mapColumn(col, (v) => (v == null ? null : (position.get(v) ?? null))) : col));
  return { ...payload, data: cols as uPlot.AlignedData, yCategories: cat.labels };
}

/** How many rows have BOTH a finite x and a finite y — a channel's "usable
 *  density" against a given x source. A channel with few finite pairs can't
 *  render as a meaningful line, and worse: its stray finite values still enter
 *  uPlot's shared y-axis autoscale, squashing every other series into
 *  invisibility. Exported for lib/quickPlot.ts's availability gate. */
export function finitePairCount(xs: readonly number[], ys: readonly number[]): number {
  const n = Math.min(xs.length, ys.length);
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) count++;
  }
  return count;
}

/** A channel this much sparser than the densest candidate is excluded from
 *  the *default* (yKeys=null) view — see defaultDenseChannels. */
const MIN_DENSITY_RATIO = 0.1;

// P3.4 (docs/performance_envelope.md finding 11's divergence investigation):
// this is the density scan every default-channel-set consumer runs —
// ChannelsCard's Inspector panel calls it UNMEMOIZED on every render (no
// useMemo at all), and the Library's per-dataset sparkline (primaryChannel)
// calls it once per dataset shown. At 1M rows the `xs`/`counts` build below
// (an O(channels x rows) scan) measured several hundred ms; ChannelsCard
// alone re-paid that on every Inspector re-render — including the one a
// window focus change triggers when it activates a heavy dataset (the same
// mechanism `lib/modeling.ts`'s `channelModelingType` cache addresses; see
// its doc for why keying on the `values` array reference is safe — a
// DataStruct's `values` only gets a new reference when the data itself
// changes). Cache only the density-scan result (keyed on `(values, xKey)`);
// the metadata-hint short-circuit above stays outside the cache since it's
// already O(1)-ish and can read a channel-role/metadata change that doesn't
// necessarily bump `values`.
const denseChannelsCache = new WeakMap<readonly (readonly number[])[], Map<number | null, number[]>>();

/** The channels an untouched dataset shows by default (yKeys=null): every
 *  non-x channel, EXCLUDING ones so NaN-sparse they can't be meaningfully
 *  co-plotted with the rest (fewer than 2 finite x/y pairs, or less than 10%
 *  as dense as the densest candidate channel). Instrument files that pack many
 *  measurement types into one wide table (e.g. Quantum Design magnetometry:
 *  AC-susceptibility columns are NaN outside AC scans, DC columns NaN outside
 *  DC scans, …) are the motivating case, but the heuristic is generic — not
 *  QD-specific — so it helps any parser whose "all columns" output is
 *  column-sparse. Falls back to "every candidate" when all are equally sparse
 *  (nothing to gain by hiding any of them) or none are dense at all, so the
 *  plot is never emptied outright. The single source of truth for "what does
 *  a freshly-loaded dataset show" — shared by the main plot (effectiveChannels)
 *  and the Library thumbnail (Sparkline). Cached per `(ds.values, xKey)` —
 *  see the cache's doc above. */
export function defaultDenseChannels(ds: DataStruct, xKey: number | null = null): number[] {
  // A parser-provided default plotted set (metadata.default_value_channels —
  // e.g. reflectometry .dat picks R + fit, leaving dQ/fresnel off by default)
  // wins over the density heuristic when present and valid.
  const hint = (ds.metadata ?? {})["default_value_channels"];
  if (Array.isArray(hint)) {
    const picks = hint.filter(
      (v): v is number =>
        typeof v === "number" && Number.isInteger(v) && v >= 0 && v < ds.labels.length && v !== xKey,
    );
    if (picks.length > 0) return picks;
  }
  let byXKey = denseChannelsCache.get(ds.values);
  const cached = byXKey?.get(xKey);
  if (cached) return cached;
  const xs = xKey == null ? ds.time : ds.values.map((row) => row[xKey]);
  const candidates = ds.labels.map((_, i) => i).filter((i) => i !== xKey);
  const counts = candidates.map((c) =>
    finitePairCount(
      xs,
      ds.values.map((row) => row[c]),
    ),
  );
  const maxCount = counts.length ? Math.max(...counts) : 0;
  const result =
    maxCount === 0
      ? candidates // nothing plots anyway — don't hide any
      : (() => {
          const floor = Math.max(2, maxCount * MIN_DENSITY_RATIO);
          const dense = candidates.filter((_, i) => counts[i] >= floor);
          return dense.length > 0 ? dense : candidates;
        })();
  if (!byXKey) {
    byXKey = new Map();
    denseChannelsCache.set(ds.values, byXKey);
  }
  byXKey.set(xKey, result);
  return result;
}

/** The value-channel indices actually plotted, in order: the y selection (or the
 *  robust dense default — see defaultDenseChannels), minus the channel used as
 *  the x-axis (you can't plot a channel against itself), minus any channel
 *  carrying a non-data column role (label/ignore — those are not curves). The
 *  single source of truth shared by the fetch + the per-channel style mapping
 *  in every stage. */
export function effectiveChannels(
  ds: DataStruct,
  yKeys: number[] | null,
  xKey: number | null,
  roles?: Record<number, ChannelRole>,
  order?: number[] | null,
): number[] {
  const base = yKeys ?? defaultDenseChannels(ds, xKey);
  // only a whole channel index 0..last is a curve: a key past the last channel (a stale saved view, a deleted column),
  // a negative one (-1 is the X/time column, never a plotted Y here) or a fractional one is dropped (bug hunt 32)
  const filtered = base.filter((c) => c !== xKey && !roles?.[c] && isChannelIndex(c, ds.labels.length));
  if (!order || order.length === 0) return filtered;
  // Reorder by the user's draw order; channels absent from `order` keep their
  // natural position after the ordered ones (stable sort on the order index).
  const rank = (c: number) => {
    const i = order.indexOf(c);
    return i === -1 ? order.length + filtered.indexOf(c) : i;
  };
  return [...filtered].sort((a, b) => rank(a) - rank(b));
}

function fromResponse(r: PlotSeriesResponse): PlotPayload {
  return {
    data: r.data as uPlot.AlignedData,
    series: r.series.map((s) => ({ label: s.label, unit: s.unit, axis: s.axis ?? 0 })),
    xLabel: r.x.label,
    xUnit: r.x.unit,
    decimated: r.decimated ?? false, ...(r.rows ? { rowIds: r.rows } : {}),
    window:
      r.window?.x_min != null && r.window.x_max != null
        ? [r.window.x_min, r.window.x_max]
        : null,
  };
}

/** Append an accent-highlighted points-companion per series for the selected
 *  rows (value where selected, null elsewhere) so the plot echoes the worksheet
 *  selection. Runs last (on the already-masked/overlaid payload), so a selected
 *  row that is also hidden stays hidden. No-op when nothing is selected. */
export function highlightSelectedPayload(payload: PlotPayload, selected: Set<number>): PlotPayload {
  if (selected.size === 0) return payload;
  const [x, ...ys] = payload.data as (number | null)[][];
  const marks = ys.map((col) => mapColumn(col, (v, r) => (selected.has(r) ? v : null)));
  return {
    ...payload,
    data: [x, ...ys, ...marks] as uPlot.AlignedData,
    series: [
      ...payload.series,
      ...payload.series.map((s) => ({
        ...s,
        label: `${s.label} (selected)`,
        kind: "points" as const,
        selected: true,
      })),
    ],
  };
}

/** Clamp a dragged x-range to the plotted x-extent and return it low→high, or
 *  null for a degenerate (zero-width / out-of-range) drag. Shared by the region
 *  and select tools so both bound the band to the data the same way. */
export function clampPlottedRange(
  xs: (number | null)[],
  x0: number,
  x1: number,
): [number, number] | null {
  let min = Infinity;
  let max = -Infinity;
  for (const v of xs) {
    if (v == null || !Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === Infinity) return null; // no finite x
  const lo = Math.max(min, Math.min(x0, x1));
  const hi = Math.min(max, Math.max(x0, x1));
  return hi > lo ? [lo, hi] : null;
}

/** Everything the plot needs to fold into the drawn payload, beyond the base. */
export interface DisplayCompose {
  id: string | null;
  waterfall: number;
  dropped: Set<number>;
  /** Filter-dropped rows drawn nowhere (a subset of `dropped`, `rowstate.hiddenOnPlot`); absent = none. */
  hidden?: Set<number>;
  excludedDisplay: "hide" | "grey";
  fitOverlay: FitOverlay | null;
  baselineOverlay: BaselineOverlay | null;
  peakOverlay: PeakOverlay | null;
  /** ROI gadget family (#34) differentiate mode's dy/dx curve. Same
   *  `{datasetId,y}` shape as fitOverlay (drawn on the secondary axis so its
   *  usually-very-different scale never squashes the primary data). */
  derivOverlay: FitOverlay | null;
  selection: { datasetId: string; rows: number[] } | null;
}

/** Compose the drawn payload in the canonical layer order: waterfall offset →
 *  exclusion mask (#50/#53) → fit / baseline / peak / deriv overlays →
 *  selection brush (#50). The x-length is preserved throughout so every
 *  overlay stays index-aligned with the base series. */
export function composeDisplayPayload(payload: PlotPayload, o: DisplayCompose): PlotPayload {
  const base = applyWaterfall(payload, o.waterfall);
  const masked = maskExcludedPayload(base, o.dropped, o.excludedDisplay, o.hidden);
  const withFit = withFitOverlay(masked, o.fitOverlay, o.id);
  const withBase = withBaselineOverlay(withFit, o.baselineOverlay, o.id);
  const withPeaks = withPeakOverlay(withBase, o.peakOverlay, o.id);
  const withDeriv = withDerivOverlay(withPeaks, o.derivOverlay, o.id);
  const sel =
    o.selection && o.id && o.selection.datasetId === o.id ? new Set(o.selection.rows) : null;
  return sel ? highlightSelectedPayload(withDeriv, sel) : withDeriv;
}

/** Align an overlay y-column to the plotted payload length. The payload may have
 *  been shortened by dropTrailingEmptyRows (which only trims the TAIL), while a
 *  fit/baseline/peak overlay is built at the dataset's full row count — so a
 *  longer overlay is a prefix of the plotted rows and is truncated to align.
 *  Returns null only when the overlay is strictly SHORTER than the plotted x (a
 *  genuine mismatch that can't be aligned). Without this, an overlay on any
 *  dataset with trailing empty rows (e.g. a sparse Hc2 worksheet) silently
 *  vanishes because its full length != the trimmed payload length.
 *  NOTE: this can only handle a TAIL trim (the prefix survives). A FRONT trim
 *  (corrections' `x_min` mask) leaves a different set of rows, which lengths
 *  alone can't detect — so those overlays are invalidated at the source, when
 *  the row count changes, by store/corrections.ts's clearOverlaysFor.
 *  P3.4: `decimated` payloads are a SPARSE, reduced row set (server-side
 *  min/max bucketing), not a prefix — so the `y.length > target` truncation
 *  above would silently mis-slice a full-length overlay onto the wrong rows.
 *  `usePlotPayload.ts`'s fetch effect is the primary guard (it keeps
 *  requesting full resolution while any overlay/selection/exclusion
 *  companion is active for the fetched dataset); this is the last-resort
 *  guard in case that ever drifts — refuse to align rather than mis-render. */
function alignOverlayY(
  y: (number | null)[],
  target: number,
  decimated = false,
): (number | null)[] | null {
  if (y.length === target) return y;
  if (decimated) return null;
  if (y.length > target) return y.slice(0, target);
  return null;
}

/** Append a fit curve as an extra series, but only when the overlay belongs to
 *  the active dataset and can align to the plotted x. Otherwise return the
 *  payload unchanged — a genuinely mismatched fit silently drops out. */
export function withFitOverlay(
  payload: PlotPayload,
  overlay: FitOverlay | null,
  activeId: string | null,
): PlotPayload {
  if (!overlay || overlay.datasetId !== activeId) return payload;
  const y = alignOverlayY(overlay.y, payload.data[0].length, payload.decimated);
  if (y === null) return payload;
  const aligned = overlay.band?.map((e) => alignOverlayY(e.y, y.length, payload.decimated)) ?? [];
  const edges = aligned.includes(null) ? [] : aligned; // one unalignable edge drops the band
  return {
    ...payload,
    data: [...payload.data, y, ...edges] as uPlot.AlignedData,
    series: [...payload.series, { label: "fit", unit: "", overlay: true, ...(overlay.curveFit ? { fit: true } : {}), ...(overlay.name ? { legend: overlay.name } : {}), ...(overlay.dense && { dense: { of: overlay.dense, edge: -1 } }) }, ...edges.map((_, k) => {
      const e = overlay.band![k]!;
      return { label: e.label, unit: "", ...(e.part ? { overlay: true, part: k + 1, partBase: e.part === "base" } : { band: k + 1 }), legend: e.legend, ...(overlay.dense && { dense: { of: overlay.dense, edge: k } }) }; // (undefined = the label, as an absent key)
    })],
  };
}

/** Append the differentiate gadget's dy/dx curve (#34), same guards as
 *  withFitOverlay. Drawn on the secondary (right) Y axis — a derivative's
 *  scale is usually wildly different from the plotted data's, and sharing the
 *  primary axis would squash one or the other. */
export function withDerivOverlay(
  payload: PlotPayload,
  overlay: FitOverlay | null,
  activeId: string | null,
): PlotPayload {
  return appendOverlay(payload, overlay, activeId, { label: "dy/dx", unit: "", axis: 1, overlay: true });
}

/** `overlay` appended as ONE series `spec` when it belongs to `activeId` and
 *  aligns to the plotted x (alignOverlayY); else `payload` unchanged. The
 *  shared body of the single-column overlays (dy/dx, baseline, peaks). */
function appendOverlay(
  payload: PlotPayload,
  overlay: { datasetId: string; y: (number | null)[] } | null,
  activeId: string | null,
  spec: PlotSeriesSpec,
): PlotPayload {
  const y = overlay && overlay.datasetId === activeId
    ? alignOverlayY(overlay.y, payload.data[0].length, payload.decimated) : null;
  if (y === null) return payload;
  return {
    ...payload,
    data: [...payload.data, y] as uPlot.AlignedData,
    series: [...payload.series, spec],
  };
}

// `primaryChannel` (the Library thumbnail's channel) and `peakOverlayArray`
// (the peak workshops' marker column) live in lib/plotdataExtras.ts: only
// lazy modules call them (bundle diet slice 24). Not re-exported.

/** Append an estimated baseline as an extra line series (same guards as
 *  withFitOverlay: must belong to the active dataset and align to the x). */
export function withBaselineOverlay(
  payload: PlotPayload,
  overlay: BaselineOverlay | null,
  activeId: string | null,
): PlotPayload {
  return appendOverlay(payload, overlay, activeId, { label: "baseline", unit: "", overlay: true });
}

/** Append peak markers as a points-only series (same guards as withFitOverlay). */
export function withPeakOverlay(
  payload: PlotPayload,
  overlay: PeakOverlay | null,
  activeId: string | null,
): PlotPayload {
  // No peaks yet (empty marker column): no series, so no legend row either.
  const shown = overlay && !peakOverlayEmpty(overlay) ? overlay : null;
  return appendOverlay(payload, shown, activeId, { label: "peaks", unit: "", kind: "points", overlay: true });
}

/** Vertically offset each series for a waterfall view: series s (1-indexed among
 *  the value columns) is shifted up by (s-1)·fraction·span, where span is the
 *  combined y-range. `fraction` is 0..1 (0 = off); a no-op with <2 series. Display
 *  only: `yShift` lets the cursor readout report true values. Apply before overlays. */
export function applyWaterfall(payload: PlotPayload, fraction: number): PlotPayload {
  if (!waterfallApplies(fraction) || payload.data.length <= 2) return payload;
  const cols = payload.data as unknown as (number | null)[][];
  // The span/step rule lives in lib/waterfallOffset.ts because the EXPORT wire has to
  // resolve the identical number (BUG-013) — see that module's header.
  const step = waterfallStep(cols.slice(1), fraction);
  const data = cols.map((col, s) =>
    s === 0 ? col : col.map((v) => (v == null ? v : v + (s - 1) * step)),
  );
  return { ...payload, data: data as unknown as uPlot.AlignedData, yShift: cols.map((_, s) => (s && (s - 1) * step)) };
}

/** Fetch plot series from the backend; fall back to client packing offline.
 *  `xKey` selects a value channel as the x-axis (null = ds.time); `yKeys` is the
 *  effective plotted-channel list (already excluding the x channel). */
/**
 * Trim trailing rows that yield NO plottable point from the END of the payload.
 * A row is unplottable when its x is null/non-finite, OR (when there are y series)
 * every y at that row is null/non-finite. Imported worksheets — Origin especially
 * — carry "allocated but unfilled" trailing rows in two shapes: sometimes as
 * trailing null x (the nrows-counts-allocated artifact), and sometimes as a
 * formula-filled x column (e.g. 0..10 across every allocated row) whose measured
 * y columns stop after the first handful of points. uPlot optimizes x-axis
 * autoscale by reading the LAST array element as the max (it assumes x is sorted
 * ascending), so either tail stretches the x-range far past the real data and
 * collapses the actual points against the left edge on first view (the near-
 * vertical-line symptom). A row with no drawable point is safe to drop; interior
 * gaps are left in place (uPlot draws them as gaps) so plot-brush row indices stay
 * aligned with the source rows.
 *
 * A THIRD Origin artifact (byte-verified across ~10 books, e.g. Book6 rows
 * 160-179 of 180): over-allocated worksheet storage whose unfilled tail rows
 * read exactly 0.0 in EVERY column simultaneously — a "point", not a gap, so
 * the check above doesn't catch it. Trailing zero rows break x-ascending
 * (dQ resets to 0) and draw a wrap-around line back to the origin on a
 * hysteresis-loop-style plot. A row is ALSO prunable when x is exactly 0 and
 * every plotted y at that row is a finite exact 0 — any NaN or non-zero finite
 * y disqualifies it (a mixed NaN+zero row is left to the rule above instead,
 * never newly pruned by this one). Trade-off: a series that legitimately ends
 * on a single real (0,0) sample is indistinguishable from padding and gets
 * pruned too — accepted, since the padding artifact is common and far worse
 * left in, while a genuine (0,0) tail point is rare.
 */
export function dropTrailingEmptyRows(payload: PlotPayload): PlotPayload {
  const cols = payload.data as (number | null)[][];
  const x = cols[0];
  const hasY = cols.length > 1;
  const finite = (v: number | null | undefined): boolean => v != null && Number.isFinite(v);
  const plottable = (i: number): boolean => {
    if (!finite(x[i])) return false; // no x → no point
    if (!hasY) return true; // x-only payload: x alone decides
    for (let c = 1; c < cols.length; c++) if (finite(cols[c][i])) return true;
    return false; // x present but every y empty → nothing to draw at this row
  };
  // Over-allocated-storage padding: x AND every plotted y simultaneously an
  // exact finite 0. `v !== 0` disqualifies null/NaN/non-zero in one check.
  const allZeroRow = (i: number): boolean => {
    if (!hasY) return false; // an x-only zero sample is real data, never padding
    if (x[i] !== 0) return false;
    for (let c = 1; c < cols.length; c++) if (cols[c][i] !== 0) return false;
    return true;
  };
  let end = x.length;
  while (end > 0 && (!plottable(end - 1) || allZeroRow(end - 1))) end--;
  if (end === x.length) return payload; // no trailing prunable tail — fast path
  const data = cols.map((col) => col.slice(0, end));
  return { ...payload, data: data as uPlot.AlignedData };
}

/** `decimateWidth`: a target-pixel-width hint (P3.4) — when non-null, asks the
 *  server to min/max-bucket-decimate the response to that draw contract
 *  BEFORE it crosses the wire (see routes/plot.py + calc/decimate.py), instead
 *  of shipping every row and discarding most of it client-side. Callers gate
 *  this via `plotDecimate.ts`'s `decimationRequestEligible` PLUS their own
 *  overlay-activity check (see usePlotPayload.ts's `hasOverlayCompanions`) —
 *  fetchPlot itself does no eligibility filtering, it only forwards the hint.
 *  Ignored entirely by the offline fallback (`buildColumns` always returns
 *  every row — client-side decimation, not this route, is its speed path).
 *
 *  `xMin`/`xMax` (P3.4 zoom-refetch residual): the committed X view window of
 *  a follow-up request re-fetching an already-decimated payload at full local
 *  detail — see `usePlotPayload.ts`'s windowed re-fetch effect, the sole
 *  caller that passes them. Both or neither (matches `routes/plot.py`'s own
 *  pairing rule); `null` (the default, every pre-existing caller) requests no
 *  window. `signal` lets that effect abort a superseded windowed fetch
 *  (latest-wins coalescing for rapid successive zooms/pans) — an abort
 *  propagates as a rejection rather than silently falling back to the offline
 *  path, which would otherwise hand back the FULL unwindowed dataset in place
 *  of a cancelled request. */
export async function fetchPlot(
  ds: DataStruct,
  yLog: boolean,
  xLog = false,
  yKeys: number[] | null = null,
  y2Keys: number[] | null = null,
  xKey: number | null = null,
  decimateWidth: number | null = null,
  xMin: number | null = null,
  xMax: number | null = null,
  signal?: AbortSignal,
  columnProps?: Dataset["columnProps"],
): Promise<PlotPayload> {
  // No rows (a live graph whose curves are all unresolved): nothing to ask the
  // server -- it answers 422 for labels without rows. The client builder gives
  // the empty payload the stage's normal empty state draws.
  if (ds.time.length === 0) return dropTrailingEmptyRows(buildColumns(ds, y2Keys, xKey, yKeys));
  try {
    const r = await plotSeries(
      {
        dataset: ds,
        y_log: yLog,
        x_log: xLog,
        x_key: xKey ?? undefined,
        y_keys: yKeys ?? undefined,
        y2_keys: y2Keys ?? undefined,
        decimate_width: decimateWidth ?? undefined,
        x_min: xMin ?? undefined,
        x_max: xMax ?? undefined,
      },
      signal,
    );
    const data = r.kept ? (await import("./plotUngap")).ungap(r.data, r.kept) as typeof r.data : r.data;
    return dropTrailingEmptyRows(withHostedY({ ...fromResponse({ ...r, data }), ...xTimeFlags(ds, xKey, columnProps), ...yTimeFlags(ds, yKeys, y2Keys, columnProps) }, ds, yKeys ?? defaultDenseChannels(ds, xKey)));
  } catch (err) {
    // An intentional cancellation (a newer commit superseded this fetch)
    // must never be treated as "we're offline" -- the offline fallback below
    // returns the FULL, un-windowed dataset, which would silently clobber a
    // still-valid windowed view with the wrong data. Propagate instead and
    // let the caller's own cancellation handling (a `cancelled` flag closure)
    // discard it.
    if (signal?.aborted) throw err;
    return dropTrailingEmptyRows(buildColumns(ds, y2Keys, xKey, yKeys));
  }
}
