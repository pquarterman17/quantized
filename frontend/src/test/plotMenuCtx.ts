// A PlotMenuContext of spies, and label readers, for the plot menu tests.

import { vi } from "vitest";

import type { ContextMenuItem } from "../components/overlays/ContextMenu";
import type { MenuSeries, PlotMenuContext } from "../lib/plotMenu";

export function makeCtx(over: Partial<PlotMenuContext> = {}): PlotMenuContext {
  const fn = () => vi.fn();
  return {
    series: null, zone: "plot", canHide: true,
    scale: { x: "linear", y: "linear", y2: "linear" },
    tickMode: { x: "auto", y: "auto", y2: "auto" },
    reversed: { x: false, y: false, y2: false },
    setScale: fn(), setTickMode: fn(), toggleReverse: fn(), autoscaleAxis: fn(), setLimits: fn(), axisSettings: fn(),
    showGrid: true, showLegend: true, setShowGrid: fn(), setShowLegend: fn(), resetView: fn(),
    copyFigure: fn(), copyImage: fn(), copyData: fn(), addTextHere: fn(),
    insert: { arrow: fn() }, formatAxes: fn(),
    analyze: { curveFit: fn(), findPeaks: fn(), baseline: fn(), integrate: fn(), regionStats: fn() },
    peakRange: null, fitPeakRange: fn(),
    defaultTrace: "Line",
    setColor: fn(), setStyle: fn(), setLine: fn(), setMarker: fn(), resetStyle: fn(), toggleHidden: fn(),
    rename: fn(), toggleY2: fn(), order: fn(), canMoveSeries: vi.fn(() => true), fitCurve: fn(),
    ...over,
  };
}

/** A context with everything the live graph can offer, for the row-cap tests. */
export function fullCtx(over: Partial<PlotMenuContext> = {}): PlotMenuContext {
  const fn = () => vi.fn();
  return makeCtx({
    previousView: fn(), copyFigureSvg: fn(), exportFigure: fn(), sendToReport: fn(),
    insert: { title: fn(), refLine: fn(), shade: fn(), arrow: fn(), inset: fn() },
    legendFormat: fn(), colorGradient: fn(), pasteFormatParts: fn(), layerContents: fn(),
    exchange: { on: false, toggle: fn() },
    linkAxis: fn(), breakAxis: fn(), removeCurve: fn(), openDetails: fn(),
    peakRange: { lo: 1, hi: 2, source: "gadget region" },
    pointMask: { selected: 3, excludedSelected: 1, excluded: 4, exclude: fn(), include: fn(), includeAll: fn() },
    sliceItems: [{ label: "Keep only selected points (3)", run: fn() }, { separator: true }],
    pointUnder: { row: 4, excluded: false, toggle: fn(), format: fn() },
    curveExtras: [
      { label: "Change Y", submenu: [{ label: "M", run: fn() }] },
      { label: "Change X", submenu: [{ label: "H", run: fn() }] },
      { label: "Change Worksheet", submenu: [{ label: "S2", run: fn() }] },
      { label: "Hide others", run: fn() },
      { label: "Show all", run: fn() },
    ],
    ...over,
  });
}

export const series = (over: Partial<MenuSeries> = {}): MenuSeries => ({
  channel: 2, label: "Moment (emu)", style: {}, hidden: false, onY2: false, ...over,
});

export const name = (it: ContextMenuItem): string =>
  "separator" in it ? "—" : "header" in it ? `#${it.header}` : "swatches" in it ? "@swatches" : it.label;
export const names = (items: ContextMenuItem[]) => items.map(name);
/** Every label at any depth. */
export const deep = (items: ContextMenuItem[]): string[] => items.flatMap((i) => [name(i), ...("submenu" in i ? deep(i.submenu) : [])]);
/** How many rows the menu draws at its top level. */
export const rows = (items: ContextMenuItem[]): number => items.filter((i) => !("separator" in i) && !("header" in i)).length;

export type Found = ContextMenuItem & { run: () => void; disabled?: boolean; title?: string; checked?: boolean; radio?: boolean; submenu: ContextMenuItem[]; shortcutLabel?: string };
export function find(items: ContextMenuItem[], label: string): Found {
  const it = items.find((i) => name(i) === label);
  if (!it) throw new Error(`no entry ${label} in ${names(items).join(" | ")}`);
  return it as Found;
}
export const sub = (items: ContextMenuItem[], label: string) => find(items, label).submenu;
