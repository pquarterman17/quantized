// The Origin-figure half of `lib/originOverlay.ts` (bundle headroom slice 18,
// `plans/BUNDLE_HEADROOM.md`): building a cross-book figure's overlay dataset
// and reading its stamped styles and legend captions back. Only the lazy
// Origin-apply body (`store/originApplyRun.ts`) calls these, so they moved
// here verbatim. The parent does NOT re-export them: measured, an `export *`
// kept this module in the parent's eager chunk. The shared
// segment-concatenation core stays in the parent, which the eager "Plot
// selected together" path also uses.

import { withOriginPage } from "./originPageInfo";
import {
  curveDisplayName,
  legendCaption,
  originCurveSeriesStyle,
  readableSheetCurveLabel,
} from "./originCurveText";
import { sanitizeBindings, type ErrorBinding } from "./errorRoles";
import { curveErrorBindings } from "./originCurveErrorRoles";
import { hostedReadMap, hostedYMap, onHostY } from "./originHostedLayers";
import { yAxisColumns } from "./originMultiYLayers";
import { originSheetName } from "./grouping";
import { bindVectorEnds } from "./originOverlayVectors";
import { assembleOverlay, ORIGIN_OVERLAY_VERSION, textColumnLabels, type OverlayBound } from "./originOverlay";
import { stampFillBetween } from "./originOverlayFill";
import { framesCoincide } from "./originPanels";
import { sameAxisRange } from "./originSameRange";
import { ownsYAxis } from "./originSharedAxes";
import { textXLetter } from "./originRecordedX";
import { hasRowFilter, rowFilteredViews } from "./originRowFilter";
import { hasMaskedCells, maskOverlay } from "./originOverlayMask";
import { excludedOverlayRows, windowOverlay } from "./originOverlayWindow";
import { hasRowNumbers, rowNumberView } from "./originRowNumbers";
import { functionSheet } from "./originFunctionPlot";
import { needsOwnColumns, plotsXColumn, withXAsColumn } from "./originXAsY";
import type { AxisFormat, TopAxis } from "./axisFormat";
import type { Dataset, DataStruct, OriginCurve, OriginFigure, SeriesStyle } from "./types";

/** Construct regenerated overlay geometry without carrying row/column-dependent
 * state from the previous derivation. User organization and annotations are
 * safe to retain because they do not reinterpret the rebuilt data. */
export function originOverlayDataset(
  id: string,
  name: string,
  data: DataStruct,
  sourceId: string,
  refreshedById: string,
  existing?: Dataset,
): Dataset {
  const stamped = {
    ...data,
    metadata: {
      ...data.metadata,
      // `source` is the canonical graph-family id used to reuse one dataset;
      // `entry` is the specific layer whose curves currently occupy it.
      // A single-X sibling does not rebuild the family overlay, so consumers
      // must not infer its contents from family identity alone.
      origin_overlay_source: sourceId,
      origin_overlay_entry: refreshedById,
      origin_overlay_version: ORIGIN_OVERLAY_VERSION,
    },
  };
  return {
    id,
    name,
    data: stamped,
    // the rows the user excluded in the source books, at their places in the overlay
    ...(Array.isArray(data.metadata?.origin_overlay_excluded) ? { excludedRows: data.metadata.origin_overlay_excluded as number[] } : {}),
    ...(existing?.notes !== undefined ? { notes: existing.notes } : {}),
    ...(existing?.tags !== undefined ? { tags: existing.tags } : {}),
    ...(existing?.group !== undefined ? { group: existing.group } : {}),
    ...(existing?.folderId !== undefined ? { folderId: existing.folderId } : {}),
    ...(existing?.order !== undefined ? { order: existing.order } : {}),
  };
}

/** Letter -> 0-based value-channel index via origin_column_names, or -1;
 *  the designation-X letter maps to the time column (-2 sentinel). */
function channelOf(meta: Record<string, unknown>, letter: string): number {
  if (letter && letter === String(meta.x_column_name ?? "")) return -2;
  const names = Array.isArray(meta.origin_column_names)
    ? (meta.origin_column_names as unknown[]).map(String)
    : [];
  return names.indexOf(letter);
}

/** The books a figure's decoded curves resolve to among `datasets` (unique,
 *  in curve order). Only books with an importable dataset count. */
export function overlayBooks(figure: OriginFigure, datasets: Dataset[]): Dataset[] {
  const out: Dataset[] = [];
  for (const c of figure.curves ?? []) {
    const ds = datasets.find(
      (d) => String((d.data.metadata ?? {}).origin_book ?? "") === c.book,
    );
    if (ds && !out.includes(ds)) out.push(ds);
  }
  return out;
}

/** Recover the per-column line/scatter styles stamped by buildOverlayDataset
 *  into an overlay's metadata, as a channel-index → SeriesStyle map ready for
 *  the store's `seriesStyles`. Empty for a non-overlay dataset. */
export function overlayCurveStyles(data: DataStruct | null | undefined): Record<number, SeriesStyle> {
  const arr = (data?.metadata ?? {})["origin_curve_styles"];
  if (!Array.isArray(arr)) return {};
  const out: Record<number, SeriesStyle> = {};
  arr.forEach((s, i) => {
    if (s) out[i] = s as SeriesStyle;
  });
  return out;
}

/** Recover the per-column legend captions stamped by buildOverlayDataset into
 *  an overlay's metadata, as a channel-index → label map ready for the
 *  store's `seriesLabels` (fix #4). Already resolved via
 *  `legendCaption` at build time (`%(n)` -> the nth curve's display
 *  name, `\l(n)` swatch stripped) — this is just the read-back, no further
 *  substitution here. Empty for a non-overlay dataset or one whose figure had
 *  no legend_labels. */
export function overlayCurveLabels(data: DataStruct | null | undefined): Record<number, string> {
  const arr = (data?.metadata ?? {})["origin_curve_labels"];
  if (!Array.isArray(arr)) return {};
  const out: Record<number, string> = {};
  arr.forEach((s, i) => {
    if (typeof s === "string") out[i] = s; // "" = no legend row (F-501)
  });
  return out;
}

/** How a curve's book reads in its key: a later sheet by its tab name where the
 *  import proved one (`FitBook (FitNLCurve1)`), else Origin's `Book@N`. */
function bookKey(book: string, ds: Dataset): string {
  const at = book.indexOf("@");
  const sheet = at > 0 ? originSheetName(ds) : "";
  return sheet ? `${book.slice(0, at)} (${sheet})` : book;
}

/** Each of `figure`'s curves resolved to an overlay column (dataset, x and y
 *  channel, label, style, legend caption), in curve order. Curves whose
 *  letters don't map to decoded channels are skipped -- partial recall must
 *  degrade gracefully, never invent data. */
function boundCurves(figure: OriginFigure, books: Dataset[]): { bound: OverlayBound[]; errorCols: Record<number, number>; roles: ErrorBinding[]; cols: Map<number, number> } {
  // Resolve each curve to (dataset, x-channel, y-channel) up front.
  const legend = figure.legend_labels ?? [];
  // The nth entry of figure.curves' own display name (undefined where the
  // book/channel never resolved) — a pre-pass so resolveLegendTemplate's
  // `%(n)` substitution can look up ANY curve in the layer, not just the one
  // currently being bound (a legend entry is not required to reference only
  // itself). Same "book:channel" resolution the main loop below repeats to
  // build each Bound entry; kept as a light separate pass for that reason.
  const curveNames: (string | undefined)[] = (figure.curves ?? []).map((c) => {
    const ds = functionSheet(c) ?? books.find((d) => String((d.data.metadata ?? {}).origin_book ?? "") === c.book);
    if (!ds) return undefined;
    const yCh = channelOf((ds.data.metadata ?? {}) as Record<string, unknown>, c.y);
    // Comment-first (curveDisplayName): Origin's %(n) auto text substitutes
    // the bound column's Comment when set — validated on PNR.opj Graph1's
    // cross-book layer ("700 mT"/"1.5 mT from 700mT" are Comments).
    return yCh >= 0 ? curveDisplayName(ds, c.y, yCh) : undefined;
  });
  const bound: OverlayBound[] = [];
  const errorCols: Record<number, number> = {}; // curve column -> its Origin error-bar column
  const roles: ErrorBinding[] = []; // asymmetric / X error-bar columns (originCurveErrorRoles)
  const cols = new Map<number, number>(); // figure curve index -> its overlay column (a curve left out has none)
  // curveIdx tracks this curve's position among ALL of figure.curves (even
  // ones skipped below for an unresolved book/channel) — the SAME "\l(n)"
  // numbering Origin's legend uses across the whole layer, not per-book.
  const bookOf = (c: OriginCurve) =>
    functionSheet(c) ?? books.find((d) => String((d.data.metadata ?? {}).origin_book ?? "") === c.book);
  // A recorded TEXT X (category positions 1..N, `textXLetter`) holds only when
  // EVERY curve of the layer sits on one with the SAME cells: across books, a
  // text-X curve beside a numeric-X one (or two books' differing text columns
  // under one letter) is not one axis, so its text curves are left out
  // (no channel -> dropped below), never drawn at positions on a guess.
  const textKey = (c: OriginCurve): string | null => {
    const d = bookOf(c);
    return d && c.x && textXLetter(figure, d) === c.x ? JSON.stringify(textColumnLabels(d.data, c.x)) : null;
  };
  const keys = (figure.curves ?? []).filter((c) => bookOf(c)).map(textKey);
  const categoryOk = keys.length > 0 && keys.every((k) => k !== null && k === keys[0]);
  const filtered = rowFilteredViews(); // B-37: one copy per (book, condition)
  figure.curves?.forEach((c, curveIdx) => {
    const book = bookOf(c);
    // A worksheet-filtered curve draws from a copy holding only the rows the
    // filter keeps; one it cannot evaluate is skipped, never drawn with all rows.
    if (c.xRows && c.rowFilter) return; // two views of one book do not compose: not drawn, never guessed
    const ds = book && c.rowFilter ? filtered(book, c.rowFilter) : book && c.xRows ? rowNumberView(book, c.xStart, c.xStep) : book && plotsXColumn(book, c) ? withXAsColumn(book) : book;
    if (!ds) return;
    const meta = (ds.data.metadata ?? {}) as Record<string, unknown>;
    const yCh = channelOf(meta, c.y);
    if (yCh < 0) return; // dropped/undecoded column — skip honestly
    // A recorded TEXT X (category positions 1..N, `textXLetter`) has no value channel.
    const xText = categoryOk && c.x && textXLetter(figure, ds) === c.x ? c.x : undefined;
    // B-37: a filtered curve over text categories is not proven (which categories stay?)
    if (xText && c.rowFilter) return;
    const xCh = xText ? -3 : c.x ? channelOf(meta, c.x) : -2;
    // An x-LETTER present in the figure but mapping to no decoded channel
    // (channelOf -> -1) must NOT be coerced to the time column (-2): blocks are
    // keyed by (dataset, xCh), so a -2 alias would silently plot this curve
    // against an UNRELATED curve's x (contamination) or collapse two real
    // curves into one block. We can't know its true x, so drop it honestly —
    // exactly like the undecoded-y case above (never invent data).
    if (c.x && xCh === -1) return;
    const label = ds.data.labels[yCh] || c.y;
    const cd = meta.column_designations as Record<string, unknown> | undefined;
    bound.push({
      ds,
      xCh,
      ...(xText ? { xText } : {}),
      yCh,
      label: c.function ? label : `${bookKey(c.book, ds)}: ${label}`,
      unit: ds.data.units[yCh] ?? "",
      style: withOriginPage(originCurveSeriesStyle(c, figure), figure), // Origin's page rides with the sizes (F-530)
      // a plotted X column is a curve here: still marked X, the export would pair the columns after it with it (F-1672)
      designation: cd && cd[c.y] !== "X" ? String(cd[c.y] ?? "Y") : "Y",
      legendLabel: figure.legend_unlisted?.includes(curveIdx)
        ? "" // no row in Origin's legend; the curve stays plotted (F-501)
        : (curveIdx < legend.length && legend[curveIdx]
            ? legendCaption(legend[curveIdx], curveNames)
            : readableSheetCurveLabel(
                c.book,
                c.y,
                ds.data.labels[yCh] || "",
                meta,
                curveNames[(figure.curves ?? []).findIndex((p) => p.book === c.book.split("@")[0])],
              )) || undefined, // an empty caption elsewhere stays "no caption", as before
    });
    const at = bound.length - 1; // this curve's overlay column
    cols.set(curveIdx, at);
    // Origin's error-bar plot on this curve (OriginCurve.yErr): its column
    // rides in the curve's own block, right after it, as whiskers only. The
    // block key includes a text X (`originOverlay.blockKey`), so it is copied.
    const eCh = c.yErr ? channelOf(meta, c.yErr) : -1;
    if (eCh >= 0 && eCh !== yCh) {
      errorCols[at] = bound.length;
      bound.push({
        ds, xCh, ...(xText ? { xText } : {}), yCh: eCh, label: `${bookKey(c.book, ds)}: ${ds.data.labels[eCh] || c.yErr}`,
        unit: ds.data.units[eCh] ?? "", style: null, designation: "Y-error", legendLabel: undefined,
      });
    }
    // Its asymmetric / X bars: each column rides the same block, as "Y" so no
    // designation pairing reads it as symmetric, and binds by overlay column.
    for (const e of curveErrorBindings(c, yCh, (l) => channelOf(meta, l))) {
      roles.push({ ...e, channel: bound.length, target: at });
      bound.push({
        ds, xCh, ...(xText ? { xText } : {}), yCh: e.channel, label: `${bookKey(c.book, ds)}: ${ds.data.labels[e.channel] || e.channel}`,
        unit: ds.data.units[e.channel] ?? "", style: null, designation: "Y", legendLabel: undefined,
      });
    }
  });
  return { bound, errorCols, roles, cols };
}

/** Build the overlay DataStruct for a figure whose curves span ≥2 books, or
 *  null when it doesn't (single-book figures use the plain channel-selection
 *  path). `y2Figure` (A8): the right-axis layer of a double-Y graph window
 *  (`overlayDoubleYPair`) -- its curves join the overlay AFTER the main
 *  layer's, and their column indices are stamped as
 *  `metadata.origin_overlay_y2` so the apply puts them on the right axis. */
export function buildOverlayDataset(
  figure: OriginFigure,
  datasets: Dataset[],
  y2Figure?: OriginFigure,
  /** A2: build even a single-X overlay, because a curve's RECORDED X differs
   *  from the X the plain path would draw it against (`recordedXConflicts`). */
  ownX = false,
  /** B2: `y2Figure` is instead a TOP-X layer (`overlayTopXPair`): its curves
   *  share the main Y axis, and their X is mapped onto the main layer's X. */
  topX?: TopXMap,
  /** F-480: Origin's plot range (0-based, inclusive) of every curve of the layer; rows outside it are blanked. */
  window?: { from: number; to: number },
  /** F-550: draw no point for a masked cell. Off for a Stat page, which draws its own view of the sheet. */
  masks = true,
  /** F-1173: layers whose own Y axis Origin draws none for, standing over `figure`'s frame: their curves ride the overlay on `figure`'s Y. */
  hosted: OriginFigure[] = [],
  /** F-1174: layers above the second, each with its own Y axis (`multiYLayerGroup`): their curves ride the overlay after `y2Figure`'s on Y3, Y4, ... */
  yExtra: OriginFigure[] = [],
): DataStruct | null {
  const main = boundCurves(figure, overlayBooks(figure, datasets));
  stampFillBetween(figure, main.bound, main.cols); // a band between plots, whichever books they come from (F-1380)
  const ends = bindVectorEnds(figure, main.bound, main.cols); // the arrows' end columns (F-1676)
  const hostedParts = hosted.map((h) => ({ fig: h, map: hostedYMap(figure, h), bound: boundCurves(h, overlayBooks(h, datasets)).bound }));
  const hostedBound = hostedParts.flatMap((p) => onHostY(p.bound, p.map, p.fig.show_legend !== false));
  const extraBound = yExtra.map((e) => boundCurves(e, overlayBooks(e, datasets)).bound); // listed in the one legend like the right layer's (Origin's TEP pictures list every curve)
  const rightRaw = y2Figure
    ? boundCurves(y2Figure, overlayBooks(y2Figure, datasets))
    : { bound: [] as OverlayBound[], errorCols: {} as Record<number, number>, roles: [] as ErrorBinding[], cols: new Map<number, number>() };
  if (y2Figure) stampFillBetween(y2Figure, rightRaw.bound, rightRaw.cols, main.bound.length);
  const right = topX ? { ...rightRaw, bound: onMainX(rightRaw.bound, topX) } : rightRaw;
  // B-37: a row-filtered curve draws only through this overlay, so even one
  // curve on one block is built (`figureChannelSelection` leaves it out).
  const allBound = [...main.bound, ...right.bound, ...extraBound.flat(), ...hostedBound];
  // F-550: a curve with masked cells draws only through this overlay, whose copy of its Y cells is blank there.
  const masked = masks && hasMaskedCells(allBound);
  const own = ownX || hasRowFilter(figure, y2Figure) || hasRowNumbers(figure, y2Figure) || needsOwnColumns(datasets, figure, y2Figure) || masked || hostedBound.length > 0 || extraBound.length > 0;
  const assembled = assembleOverlay(allBound, figure.name || "", own);
  if (!assembled) return assembled;
  const titled = figure.x_title_curve === undefined ? undefined : main.bound[main.cols.get(figure.x_title_curve) ?? -1];
  if (titled) {
    const { x_column_long, x_column_unit } = assembleOverlay([titled], "", true)?.metadata ?? {};
    assembled.metadata = { ...assembled.metadata, x_column_long, x_column_unit };
  }
  const { overlay: stacked, hidden } = masked ? maskOverlay(assembled, allBound) : { overlay: assembled, hidden: {} };
  if (Object.keys(hidden).length) stacked.metadata = { ...stacked.metadata, origin_masked_hidden: hidden };
  const out = window ? windowOverlay(stacked, allBound, window) : stacked;
  // Error-bar columns (#778) for BOTH layers; the right layer's indices sit
  // after the main layer's, so they shift by main.bound.length.
  const n = main.bound.length;
  const errorCols: Record<number, number> = { ...main.errorCols };
  for (const [k, v] of Object.entries(right.errorCols)) errorCols[Number(k) + n] = v + n;
  const roles = [...main.roles, ...right.roles.map((e) => ({ ...e, channel: e.channel + n, target: e.target + n }))];
  const extra: Record<string, unknown> = {};
  const excluded = excludedOverlayRows(allBound);
  if (excluded.length) extra.origin_overlay_excluded = excluded;
  if (right.bound.length && (!topX || topX.ownY)) extra.origin_overlay_y2 = right.bound.map((_, i) => n + i);
  if (Object.keys(errorCols).length) extra.origin_overlay_errors = errorCols;
  if (roles.length) extra.origin_overlay_error_roles = roles;
  if (ends.length) extra.origin_overlay_ends = ends;
  if (extraBound.length) extra.origin_overlay_yn = yAxisColumns(n + right.bound.length, extraBound);
  if (hostedBound.length) extra.origin_overlay_hosted = hostedReadMap(n + right.bound.length + extraBound.flat().length, hostedParts);
  return Object.keys(extra).length ? { ...out, metadata: { ...out.metadata, ...extra } } : out;
}

/** The overlay columns `buildOverlayDataset` put on the right axis; [] for
 *  any other dataset. */
export function overlayY2Columns(data: DataStruct | null | undefined): number[] {
  const arr = (data?.metadata ?? {})["origin_overlay_y2"];
  return Array.isArray(arr) ? arr.filter((v): v is number => Number.isInteger(v)) : [];
}

/** [lower, upper] when `family` (one graph window's layers) is a double-Y
 *  window, whichever datasets its layers use (`doubleYPartner` takes only a
 *  same-dataset pair), so a cross-book main layer no longer drops its right-axis layer
 *  (A8: Absorption-D3 Cys_Cu, CAM-B3Lyp). The spatial merge's geometry test
 *  (`isFrameCoincidentY2Overlay`) minus its same-dataset rule: exactly two
 *  layers, both with curves, the SAME X range, DIFFERENT Y ranges, and frames
 *  that are decoded and coincide. null otherwise. */
export function overlayDoubleYPair<T extends { figure: OriginFigure }>(family: T[]): [T, T] | null {
  if (family.length !== 2) return null;
  const [lower, upper] = [...family].sort((a, b) => (a.figure.layer ?? 1) - (b.figure.layer ?? 1));
  const [a, b] = [lower.figure, upper.figure];
  if (!(a.curves ?? []).length || !(b.curves ?? []).length) return null;
  if (!sameAxisRange(a.x_from, a.x_to, a.x_log, b.x_from, b.x_to, b.x_log)) return null;
  // the same Y range is one scale, unless the upper layer draws an axis of its own on the right (F-1661: glass Graph5)
  if (sameAxisRange(a.y_from, a.y_to, a.y_log, b.y_from, b.y_to, b.y_log) && !ownsYAxis(a, b)) return null;
  return onOneFrame(a, b) ? [lower, upper] : null;
}

/** Two layers on one frame. Frames must be DECODED and coincide: two stacked panels with undecoded frames keep the spatial
 *  multi-panel apply (fail closed toward it). An upper layer whose axes the file puts on the top and the right only stands on
 *  the lower one's frame whether or not the frames decoded: a panel of its own has a bottom or a left axis (F-1662). */
function onOneFrame(a: OriginFigure, b: OriginFigure): boolean {
  if (a.frame && b.frame) return framesCoincide(a.frame, b.frame);
  return !a.frame && !b.frame && !!b.axis_sides?.length && b.axis_sides.every((s) => s === "top" || s === "right");
}

/** An overlay's Origin error-bar columns (`origin_overlay_errors` and
 *  `origin_overlay_error_roles`, stamped by `buildOverlayDataset`): curve
 *  column -> symmetric error column, the asymmetric / X bindings, and the
 *  error columns themselves (whiskers, never their own series), with the end
 *  columns of vector curves (`origin_overlay_ends`), hidden the same way. */
export function overlayErrorState(data: DataStruct | null | undefined): {
  errKeys: Record<number, number>; roles: ErrorBinding[]; errorColumns: number[];
} {
  const meta = data?.metadata ?? {};
  const raw = meta["origin_overlay_errors"];
  const errKeys: Record<number, number> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (Number.isInteger(Number(k)) && Number.isInteger(v)) errKeys[Number(k)] = v as number;
    }
  }
  const roles = sanitizeBindings(meta["origin_overlay_error_roles"], data?.labels.length ?? 0) ?? [];
  const ends = meta["origin_overlay_ends"];
  const cols = new Set([...Object.values(errKeys), ...roles.map((e) => e.channel), ...(Array.isArray(ends) ? (ends as number[]) : [])]);
  return { errKeys, roles, errorColumns: [...cols].sort((a, b) => a - b) };
}

/** B2: where a top-X layer's own X lands on its host's X axis. Both layers
 *  fill the SAME frame (`overlayTopXPair`), so on linear axes an upper-layer
 *  value `u` sits where the host's axis reads `scale * u + shift`. */
export interface TopXMap {
  scale: number;
  shift: number;
  /** The layer has its own Y scale too: its curves go on the right axis (F-1662). */
  ownY?: true;
}

/** [host, top] when `family` (one graph window's layers) is a top-X window:
 *  the mirror of `overlayDoubleYPair` -- exactly two layers on one frame, both
 *  with curves, with a DIFFERENT X range (SerialCore Bqqbar Graph2: mu on the
 *  bottom, 1/mu on top); `topHasOwnY` says whether the Y scales differ too. Both X axes must be linear with a non-zero span, so the upper
 *  layer's X maps onto the host's by one exact linear map (`topXMap`); a log
 *  X would need a different map, so it fails closed to the panel apply. */
export function overlayTopXPair<T extends { figure: OriginFigure }>(family: T[]): [T, T] | null {
  if (family.length !== 2) return null;
  const [lower, upper] = [...family].sort((a, b) => (a.figure.layer ?? 1) - (b.figure.layer ?? 1));
  const [a, b] = [lower.figure, upper.figure];
  if (!(a.curves ?? []).length || !(b.curves ?? []).length) return null;
  if (a.x_log || b.x_log) return null;
  if (!(a.x_to !== a.x_from && b.x_to !== b.x_from)) return null;
  if (sameAxisRange(a.x_from, a.x_to, a.x_log, b.x_from, b.x_to, b.x_log)) return null;
  return onOneFrame(a, b) ? [lower, upper] : null;
}

/** Does the upper layer of a top-X window (`overlayTopXPair`) read its own Y scale as well: another range, or an axis on the right?
 *  Its curves then go on the right axis AND the top one (Battery Graph4: an EIS curve of 0.025 to 0.25 over one of 0.02 to 0.12). */
export function topHasOwnY(host: OriginFigure, top: OriginFigure): boolean {
  return ownsYAxis(host, top) || !sameAxisRange(host.y_from, host.y_to, host.y_log, top.y_from, top.y_to, top.y_log);
}

/** The linear map from `top`'s X onto `host`'s X: both axes span the same
 *  frame width, so their ranges' ends line up. */
export function topXMap(host: OriginFigure, top: OriginFigure): TopXMap {
  const scale = (host.x_to - host.x_from) / (top.x_to - top.x_from);
  return { scale, shift: host.x_from - scale * top.x_from, ...(topHasOwnY(host, top) ? { ownY: true as const } : {}) };
}

/** The top axis that labels the host's X in `top`'s own units: the inverse
 *  of `topXMap`, as the Axis dialog's linear top axis (`lib/axisTop.ts`). */
export function topXAxis(host: OriginFigure, top: OriginFigure): TopAxis {
  const { scale, shift } = topXMap(host, top);
  return { kind: "linear", factor: 1 / scale, shift: -shift / scale, ...(top.x_title ? { title: top.x_title } : {}) };
}

/** The `xFmt` patch that gives the plot Origin's top X axis `top` (B2), or
 *  takes a previous one away: a recovered graph is a whole-view command, so
 *  an earlier graph's top axis never leaks in. `{}` when nothing changes. */
export function topAxisPatch(fmt: AxisFormat, top?: TopAxis): { xFmt?: AxisFormat } {
  if (!top && !fmt.top) return {};
  const { top: _old, ...rest } = fmt;
  return { xFmt: top ? { ...rest, top } : rest };
}

/** `bound` re-pointed at copies of their datasets whose X column is mapped by
 *  `m` (onto the host's X); one copy per (dataset, X column), so curves that
 *  shared an X block still share one. Y values are untouched. */
function onMainX(bound: OverlayBound[], m: TopXMap): OverlayBound[] {
  const copies = new Map<string, Dataset>();
  return bound.map((b) => {
    const key = `${b.ds.id}#${b.xCh}`;
    let ds = copies.get(key);
    if (!ds) {
      const d = b.ds.data;
      const xs = b.xCh === -2 ? d.time : d.values.map((row) => row?.[b.xCh] ?? NaN);
      ds = { ...b.ds, id: `${b.ds.id}#topx${b.xCh}`, data: { ...d, time: Array.from(xs, (x) => m.scale * x + m.shift) } };
      copies.set(key, ds);
    }
    return { ...b, ds, xCh: -2 };
  });
}
