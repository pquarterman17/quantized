// Zooms inside a multi-panel plot (stacked, facet, axis break, page). They live on the drawn panels only: no store field
// holds them and any redraw of the panels drops them, so they are no entry of the view history. Ctrl+Z still has to take
// them back before an older edit (store/undoRoute.ts), so each gesture is one step here, on the panels it moved.

import type uPlot from "uplot";

import { ownerDoc } from "./ownDocument";
import { pendingViews } from "./pendingView";

/** Every scale of every panel, as drawn. */
type Ranges = [uPlot, Record<string, [number, number]>][];
export interface PanelZoom {
  before: Ranges;
  after: Ranges;
}

export const panelZooms: { done: PanelZoom[]; undone: PanelZoom[] } = { done: [], undone: [] };
const DEPTH = 50;

/** Are the panels it moved still the ones on screen? */
export const panelsLive = (z: PanelZoom): boolean => z.before.every(([u]) => u.root.isConnected);

/** Forget the steps of panels that are gone, and with them the plots they held. */
export function prunePanelZooms(): void {
  for (const k of ["done", "undone"] as const) if (!panelZooms[k].every(panelsLive)) panelZooms[k] = panelZooms[k].filter(panelsLive);
}

function read(plots: readonly uPlot[]): Ranges {
  return plots.map((u) => [u, Object.fromEntries(Object.entries(u.scales).flatMap(([k, { min, max }]) => (min == null || max == null ? [] : [[k, [min, max]]])))]);
}
const same = (a: Ranges, b: Ranges): boolean =>
  a.length === b.length && a.every(([u, r], i) => u === b[i][0] && JSON.stringify(r) === JSON.stringify(b[i][1]));

/** Draw the panels at one side of a step. */
export function showPanels(ranges: Ranges): void {
  for (const [u, r] of ranges) u.batch(() => Object.entries(r).forEach(([k, [min, max]]) => u.setScale(k, { min, max })));
}

/** Watch the panels inside `host`: `made` hears of each gesture that moved them. */
export function watchPanelZooms(host: HTMLElement, plots: () => readonly uPlot[], made: (z: PanelZoom) => void): () => void {
  const doc = ownerDoc(host);
  let before: Ranges | null = null;
  let down = false;
  const settle = (drop?: boolean): boolean => {
    if (down && !drop) return !!before && !same(before, read(plots())); // a pan still held
    pendingViews.delete(settle);
    const from = before;
    before = null;
    down = false;
    const z = from && { before: from, after: read(plots()) };
    if (!z || drop || !panelsLive(z) || same(z.before, z.after)) return false;
    panelZooms.done = [...panelZooms.done.filter(panelsLive), z].slice(-DEPTH);
    panelZooms.undone = [];
    made(z);
    return false;
  };
  const begin = (e: MouseEvent): void => {
    if (e.button !== 0 || !(e.target as Element).closest(".u-over")) return;
    before ??= read(plots());
    down = e.type === "mousedown";
    pendingViews.add(settle);
    if (!down) setTimeout(settle, 0); // a double-click, which uPlot answers after this
  };
  const up = (): void => {
    if (!down) return;
    down = false;
    setTimeout(settle, 0); // uPlot sets the ranges on this same release
  };
  host.addEventListener("mousedown", begin, true);
  host.addEventListener("dblclick", begin, true);
  doc.addEventListener("mouseup", up);
  return () => {
    settle(true);
    const elsewhere = (z: PanelZoom): boolean => !z.before.some(([u]) => host.contains(u.root));
    Object.assign(panelZooms, { done: panelZooms.done.filter(elsewhere), undone: panelZooms.undone.filter(elsewhere) });
    host.removeEventListener("mousedown", begin, true);
    host.removeEventListener("dblclick", begin, true);
    doc.removeEventListener("mouseup", up);
  };
}
