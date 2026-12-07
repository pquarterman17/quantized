// One imported panel's OWN view: "the value of panel k is the import's, then its override" (docs/panels_own_contract.md).
//
// `PlotView.panelViews[key]` holds only what the user changed on that panel, laid over the values the import decoded
// (`SpatialPanel`). ONE function, `resolveSpatialViews`, folds the overrides into the very fields every reader already
// reads (`xLim`, `xLog`, `fmt`, titles, ...), and `windowSpatialSheets` (lib/panelRowRanges.ts) calls it for the screen, a
// kept window and "Export page" alike, so none of them can disagree. A page with no override comes back as the same array:
// an untouched page draws exactly as before.
//
// An entry is validated where it is READ (`ownPanelView`), never clamped: a field of the wrong type or order is ignored and
// the panel keeps the import's value. Pure: no store, no React.

import type { AxisFormat } from "./axisFormat";
import type { SeriesStyle } from "./seriesStyleTypes";
import { cleanLineStyle } from "./lineStyleSanitize";
import { cleanSymbols } from "./symbolSanitize";
import type { SpatialPanel } from "./multipanel";
import { panelRangeKey } from "./panelKey";
import { applyLinks, linksOf, type PanelLinks } from "./panelLinks";
import { sharesXWithPanelBelow } from "./panelLayout";
import { isBlankTitle } from "./sharedAxisTitle";
import { frameOf, type PanelFrame } from "./panelFrame";
import { applyPlaces, placeOf, type PlaceRect } from "./panelPlace";

export { MAX_PANEL_VIEWS } from "./panelViewsSanitize";

/** The tick-format keys a panel may override; `null` takes the page's key away (it reads as unset). */
export const PANEL_FMT_KEYS = ["mode", "digits", "divide", "divideMark", "minor", "size", "thousands", "percent", "pattern", "prefix", "suffix"] as const;
export type PanelFmtKey = (typeof PANEL_FMT_KEYS)[number];
export type PanelFmt = Partial<Record<PanelFmtKey, string | number | boolean | null>>;

/** What one panel overrides. Every field is optional: absent = the import's value. */
export interface PanelView {
  xLim?: [number, number];
  yLim?: [number, number];
  xLog?: boolean;
  yLog?: boolean;
  xStep?: number;
  yStep?: number;
  /** "" = the data-derived title; one space (`BLANK_TITLE`) = no title. */
  xAxisLabel?: string;
  yAxisLabel?: string;
  fmt?: { x?: PanelFmt; y?: PanelFmt };
  /** The panel's grid, over the page's. */
  showGrid?: boolean;
  /** One curve's look over the import's, by the curve's own channel (the panel's sheet): only the keys the user changed, `null` = that key
   *  taken away. Follows a column removal, insert or move (`lib/styleChannelRemap.remapPanelViews`). */
  seriesStyles?: Record<number, PanelStyle>;
  /** One curve's legend text, by channel. */
  seriesLabels?: Record<number, string>;
  /** `false` hides this panel's legend (the page's switch must be on). */
  showLegend?: false;
  /** The panel's legend title; "" = none. */
  legendTitle?: string;
  /** X and/or Y linked to another panel of the page: its range is the source's, straight or `factor * source + offset` (lib/panelLinks.ts). */
  links?: PanelLinks;
  /** Where the panel's frame stands on the page: `[left, top, width, height]`, fractions of the page from its top left (lib/panelPlace.ts). */
  place?: PlaceRect;
  /** A frame of its own round the panel's plot area (lib/panelFrame.ts); absent = none. */
  frame?: PanelFrame;
}

/** The curve keys a panel takes (the Line and Symbol tabs of the curve popup); the rest of a `SeriesStyle` is the page's business. */
export const PANEL_STYLE_KEYS = [
  "color", "width", "line", "dash", "marker", "markerSize", "markerShape", "markerKind", "markerFill", "markerFillColor", "markerEdge",
  "markerEdgeWidth", "markerInterior", "markerAlpha", "markerEvery", "markerText", "markerTextSize", "markerTextColor", "markerTextBold",
  "markerTextFont", "jitterX", "jitterY", "connect", "symbolGap", "lineFront", "doubleLine", "doubleKind", "lineAlpha",
] as const;
export type PanelStyle = { [K in (typeof PANEL_STYLE_KEYS)[number]]?: SeriesStyle[K] | null };

export type PanelViews = Record<string, PanelView>;

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const lim = (v: unknown): [number, number] | undefined => (Array.isArray(v) && v.length === 2 && fin(v[0]) && fin(v[1]) && v[0] < v[1] ? [v[0], v[1]] : undefined);
const step = (v: unknown): number | undefined => (fin(v) && v > 0 ? v : undefined);
const bool = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);
const text = (v: unknown): string | undefined => (typeof v === "string" && v.length <= 600 ? v : undefined);

const MAX_CURVES = 64;
const channel = (k: string): number | undefined => (/^\d{1,4}$/.test(k) ? Number(k) : undefined);
/** One curve's keys, validated as the rest of the app validates a style it reads (`cleanSymbols`, `cleanLineStyle`); a null stays a null. */
function styleOf(raw: unknown): PanelStyle | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const nulls = PANEL_STYLE_KEYS.filter((k) => o[k] === null);
  const set: Record<string, unknown> = {};
  for (const k of PANEL_STYLE_KEYS) if (o[k] !== undefined && o[k] !== null && !(typeof o[k] === "string" && (o[k] as string).length > 40)) set[k] = o[k];
  const clean = cleanLineStyle(cleanSymbols(set as SeriesStyle)) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of PANEL_STYLE_KEYS) if (clean[k] !== undefined) out[k] = clean[k];
  for (const k of nulls) out[k] = null;
  return Object.keys(out).length ? (out as PanelStyle) : undefined;
}
function perCurve<T>(raw: unknown, one: (v: unknown) => T | undefined): Record<number, T> | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const out: Record<number, T> = {};
  for (const k of Object.keys(raw).slice(0, MAX_CURVES)) {
    const ch = channel(k);
    const v = ch === undefined ? undefined : one((raw as Record<string, unknown>)[k]);
    if (ch !== undefined && v !== undefined) out[ch] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

const MODES = ["auto", "fixed", "sci", "eng"];
/** One tick-format entry as stored, or undefined: the value type each key takes, anything else dropped. */
function fmtEntry(key: string, v: unknown): string | number | boolean | null | undefined {
  if (v === null) return null;
  switch (key) {
    case "mode": return typeof v === "string" && MODES.includes(v) ? v : undefined;
    case "digits": return fin(v) && Number.isInteger(v) && v >= 0 && v <= 15 ? v : undefined;
    case "divide": return step(v);
    case "minor": return fin(v) && Number.isInteger(v) && v >= 0 && v <= 20 ? v : undefined;
    case "size": return fin(v) && v > 0 && v <= 72 ? v : undefined;
    case "divideMark": case "thousands": case "percent": return bool(v);
    case "pattern": return typeof v === "string" && v.length <= 60 ? v : undefined;
    case "prefix": case "suffix": return typeof v === "string" && v.length <= 12 && !v.includes("\\") ? v : undefined;
    default: return undefined;
  }
}
function fmtOf(raw: unknown): PanelFmt | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const out: PanelFmt = {};
  for (const k of PANEL_FMT_KEYS) {
    const v = fmtEntry(k, (raw as Record<string, unknown>)[k]);
    if (v !== undefined) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The panel's own view, validated as it is read: `views` may come from a hand-edited file, so anything that is not a record
 *  is ignored, and each field that is not valid is left out (never clamped). Undefined when nothing valid is held. */
export function ownPanelView(views: PanelViews | null | undefined, key: string): PanelView | undefined {
  if (!views || typeof views !== "object" || !Object.prototype.hasOwnProperty.call(views, key)) return undefined;
  const raw = views[key] as unknown;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const fx = fmtOf((o.fmt as Record<string, unknown> | undefined)?.x);
  const fy = fmtOf((o.fmt as Record<string, unknown> | undefined)?.y);
  const out: PanelView = {
    xLim: lim(o.xLim), yLim: lim(o.yLim), xLog: bool(o.xLog), yLog: bool(o.yLog), xStep: step(o.xStep), yStep: step(o.yStep),
    xAxisLabel: text(o.xAxisLabel), yAxisLabel: text(o.yAxisLabel), showGrid: bool(o.showGrid),
    seriesStyles: perCurve(o.seriesStyles, styleOf), seriesLabels: perCurve(o.seriesLabels, (v) => (typeof v === "string" && v.length <= 200 ? v : undefined)),
    links: linksOf(o.links), showLegend: o.showLegend === false ? false : undefined, legendTitle: typeof o.legendTitle === "string" && o.legendTitle.length <= 200 ? o.legendTitle : undefined, place: placeOf(o.place), frame: frameOf(o.frame),
    ...(fx || fy ? { fmt: { ...(fx ? { x: fx } : {}), ...(fy ? { y: fy } : {}) } } : {}),
  };
  for (const k of Object.keys(out) as (keyof PanelView)[]) if (out[k] === undefined) delete out[k];
  return Object.keys(out).length ? out : undefined;
}

/** `base` (the panel's own import-decoded format) with the override laid over it; a `null` takes the key away. */
function mergeFmt(base: Partial<AxisFormat> | undefined, own: PanelFmt | undefined): Partial<AxisFormat> | undefined {
  if (!own) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(own)) out[k] = v === null ? undefined : v;
  return out as Partial<AxisFormat>;
}

/** A log axis cannot start at or below zero: such an override is not applied (the popup refuses to write one). */
const logOk = (log: boolean | undefined, range: [number, number]): boolean => !log || !Number.isFinite(range[0] + range[1]) || (range[0] > 0 && range[1] > 0); // a cell of a panel window has no range of its own (NaN = autoscale)

/** The import's curve styles with each curve's override over them; a null takes that key away. */
function mergeStyles(base: Record<number, SeriesStyle> | undefined, own: Record<number, PanelStyle>): Record<number, SeriesStyle> {
  const out: Record<number, SeriesStyle> = { ...base };
  for (const [ch, patch] of Object.entries(own)) {
    const merged: Record<string, unknown> = { ...out[Number(ch)] };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete merged[k];
      else merged[k] = v;
    }
    out[Number(ch)] = merged as SeriesStyle;
  }
  return out;
}

/** The panel with its override folded into the fields the readers read; `own` undefined = the very same object. */
export function applyPanelView(p: SpatialPanel, own: PanelView | undefined): SpatialPanel {
  if (!own) return p;
  const xLim = own.xLim ?? p.xLim;
  const yLim = own.yLim ?? p.yLim;
  const xLog = own.xLog !== undefined && logOk(own.xLog, xLim) ? own.xLog : p.xLog;
  const yLog = own.yLog !== undefined && logOk(own.yLog, yLim) ? own.yLog : p.yLog;
  const fmtX = mergeFmt(p.fmt?.x, own.fmt?.x);
  const fmtY = mergeFmt(p.fmt?.y, own.fmt?.y);
  return {
    ...p,
    xLim, yLim, xLog, yLog,
    xStep: own.xStep ?? p.xStep,
    yStep: own.yStep ?? p.yStep,
    // x: undefined = derive from the data, null = no title (the import's own convention, SpatialPanel.xAxisLabel)
    ...(own.xAxisLabel !== undefined ? { xAxisLabel: isBlankTitle(own.xAxisLabel) ? null : own.xAxisLabel === "" ? undefined : own.xAxisLabel } : {}),
    ...(own.yAxisLabel !== undefined ? { yAxisLabel: own.yAxisLabel === "" ? undefined : own.yAxisLabel } : {}),
    ...(fmtX || fmtY ? { fmt: { ...p.fmt, ...(fmtX ? { x: fmtX } : {}), ...(fmtY ? { y: fmtY } : {}) } } : {}),
    ...(own.showGrid !== undefined ? { showGrid: own.showGrid } : {}),
    ...(own.seriesStyles ? { seriesStyles: mergeStyles(p.seriesStyles, own.seriesStyles) } : {}),
    ...(own.seriesLabels ? { seriesLabels: { ...p.seriesLabels, ...own.seriesLabels } } : {}),
    ...(own.showLegend === false ? { showLegend: false } : {}),
    ...(own.legendTitle !== undefined ? { legendTitle: own.legendTitle || undefined } : {}),
    ...(own.frame ? { frame: own.frame } : {}),
  };
}

/** The page's panels with each one's override over the import. The same array when nothing is overridden. */
export function resolveSpatialViews(panels: readonly SpatialPanel[], views: PanelViews | null | undefined): readonly SpatialPanel[] {
  if (!views || typeof views !== "object" || Object.keys(views).length === 0) return panels;
  let changed = false;
  const keys = panels.map(panelRangeKey);
  const owns = keys.map((k) => ownPanelView(views, k));
  const out = panels.map((p, i) => {
    const next = applyPanelView(p, owns[i]);
    if (next !== p) changed = true;
    return next;
  });
  // a link reads the range its source panel draws (its own override included): resolved over the panels with their views applied
  const linked = applyLinks(out, keys, owns.map((o) => o?.links));
  // then where each frame stands on the page (the ranges above do not depend on it)
  const placed = applyPlaces(linked, owns.map((o) => o?.place));
  return changed || placed !== out ? [...placed] : panels;
}

/** The panels (indices) that draw ONE shared X axis with panel `index`: Origin draws it once, below the run of flush panels that
 *  share it (`sharesXWithPanelBelow`), and every panel above reads the same range. A range edited on one of them must reach all,
 *  or the numbers under the run would label panels they do not fit. `[index]` for a panel that shares nothing. */
export function sharedXRun(panels: readonly SpatialPanel[], index: number): number[] {
  const at = (i: number, dr: number) => panels.findIndex((q) => !q.inset && !panels[i].inset && q.row === panels[i].row + dr && q.col === panels[i].col);
  const run = [index];
  for (let i = index; sharesXWithPanelBelow(panels[i], panels); ) {
    const j = at(i, 1);
    if (j < 0) break;
    run.push(j);
    i = j;
  }
  for (let i = index; ; ) {
    const j = at(i, -1);
    if (j < 0 || !sharesXWithPanelBelow(panels[j], panels)) break;
    run.unshift(j);
    i = j;
  }
  return run;
}

/** The keys of `views` that name a panel which is gone for good: its figure entry or its sheet is no longer in the project, or
 *  the page's panel of that figure is now bound to another sheet. An override of a page that is merely not in the window stays
 *  (a figure id is unique in the project), and applies again when that page returns. */
export function staleViewKeys(
  views: PanelViews | null | undefined,
  project: { figureIds: ReadonlySet<string>; datasetIds: ReadonlySet<string> },
  panels: readonly SpatialPanel[],
): string[] {
  const live = new Map<string, string>(); // first figure id of a shown panel -> its sheet
  for (const p of panels) if (p.sourceFigureIds?.[0] !== undefined) live.set(p.sourceFigureIds[0], p.datasetId);
  return Object.keys(views ?? {}).filter((key) => {
    const at = key.lastIndexOf("@");
    if (at < 0) return true;
    const sheet = key.slice(at + 1);
    if (!project.datasetIds.has(sheet) && !sheet.includes("#win:")) return true;
    if (!key.startsWith("fig:")) return false;
    const id = key.slice(4, at);
    return !project.figureIds.has(id) || (live.has(id) && live.get(id) !== sheet);
  });
}
