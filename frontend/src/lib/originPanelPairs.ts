// A double-Y pair INSIDE an Origin page of three or more layers whose curves come from different books (F-1545: PNR Graph14,
// nuclear profile on the left axis, the magnetic profiles of eight books on the right one). A panel draws one dataset, so the
// two layers used to stay two panels on one rectangle: the opaque upper one hid the lower one's curves, region bands and axis.
// Such a pair gets ONE overlay dataset, as a two-layer window does (`overlayDoubleYPair`): the lower layer's columns, then
// the upper layer's (`origin_overlay_y2`). `originSpatialPanels` then merges the two into one panel by its own rule.
// Lazy with the Origin apply (`store/originApplyPanels.ts`).

import type { SpatialPanel } from "./multipanel";
import { figureLayerFamily, type OriginFigureEntry } from "./originFigures";
import { layerName } from "./originLeftOutLayers";
import { overlayDoubleYPair, overlayY2Columns } from "./originOverlayFigure";
import { framesCoincide } from "./originPanels";
import type { DataStruct, OriginFigure } from "./types";

/** The other half of a layer the importer split over its two Y scales (`second_y_pair`, F-1604): marked, same page, same
 *  frame. To the app the two are ONE Origin layer, so anything that acts on one layer asks here. Several split layers on
 *  one frame: the halves that keep the layer numbers come first, the added ones after, in the same order. */
export function otherHalf(entry: OriginFigureEntry, all: OriginFigureEntry[]): OriginFigureEntry | null {
  if (!entry.figure.second_y_pair) return null;
  const at = JSON.stringify(entry.figure.frame);
  const halves = figureLayerFamily(entry, all).filter((e) => e.figure.second_y_pair && JSON.stringify(e.figure.frame) === at);
  const i = halves.findIndex((e) => e.id === entry.id);
  return i < 0 || halves.length % 2 ? null : halves[(i + halves.length / 2) % halves.length];
}

/** A layer that is a color map: no plot panel can draw it (F-1665). */
export const isMapLayer = (fig: OriginFigure): boolean => !!(fig.map || fig.ternary);

type PanelPart = Pick<SpatialPanel, "shapes" | "yLim" | "yLog">;

/** The (book, X column) blocks of a layer: a panel has ONE dataset and ONE X, so a pair with more needs an overlay. */
const blocks = (f: OriginFigure): string[] => (f.curves ?? []).map((c) => `${c.book}|${c.x}`);
/** A layer that is no plain XY plot (a map, a violin, a pie, bars over text categories): it draws by its own reading. */
const special = (f: OriginFigure): boolean => !!(f.map ?? f.ternary ?? f.coordinates ?? f.stat_layer ?? f.pie ?? f.bar_categories);
const turned = (f: OriginFigure): boolean => !!(f as OriginFigure & { axes_exchanged?: boolean }).axes_exchanged;

/** `[lower, upper]` pairs of `family` that one panel can draw but no single book and X column holds: the two-layer rule (one frame, one X
 *  range, two Y ranges, curves in both) with the X scale and direction of both axes alike, and no third layer on that frame. */
export function crossBookPairs(
  family: readonly OriginFigureEntry[],
  also: (low: OriginFigureEntry, up: OriginFigureEntry) => boolean = () => false, // a pair one book and X holds, that needs an overlay all the same
): [OriginFigureEntry, OriginFigureEntry][] {
  const out: [OriginFigureEntry, OriginFigureEntry][] = [];
  const sorted = [...family].sort((a, b) => (a.figure.layer ?? 1) - (b.figure.layer ?? 1));
  for (const low of sorted) {
    const here = sorted.filter((e) => e === low || (!!low.figure.frame && !!e.figure.frame && framesCoincide(low.figure.frame, e.figure.frame)));
    const pair = here[0] === low ? overlayDoubleYPair(here) : null;
    if (!pair) continue;
    const [a, b] = [pair[0].figure, pair[1].figure];
    if (special(a) || special(b) || a.x_log !== b.x_log || turned(a) !== turned(b)) continue;
    if (new Set([...blocks(a), ...blocks(b)]).size > 1 || also(pair[0], pair[1])) out.push(pair);
  }
  return out;
}

/** The pair overlay's columns that belong to layer `id`: the right-axis ones for the upper layer (`origin_overlay_right`), the
 *  rest for the lower one. null: `data` is no pair overlay, and every column is the layer's. */
export function pairColumns(data: DataStruct, id: string): ((column: number) => boolean) | null {
  const right = data.metadata?.origin_overlay_right;
  if (typeof right !== "string") return null;
  const y2 = new Set(overlayY2Columns(data));
  return (column) => y2.has(column) === (right === id);
}

/** The drawn lines of a double-Y pair's one panel: the lower layer's, then the upper layer's, whose ends are read on the upper
 *  Y axis and drawn on the left one (the same height in the frame). */
export function pairShapes(host: PanelPart, up: PanelPart): NonNullable<SpatialPanel["shapes"]> {
  const scaled = (v: number, log: boolean): number => (log ? Math.log10(v) : v);
  const onLeft = (v: number): number => {
    const [a, b] = up.yLim.map((e) => scaled(e, up.yLog));
    const [c, d] = host.yLim.map((e) => scaled(e, host.yLog));
    const t = c + ((scaled(v, up.yLog) - a) / (b - a)) * (d - c);
    return host.yLog ? 10 ** t : t;
  };
  const moved = (up.shapes ?? []).map((s) => ({
    ...s, y1: onLeft(s.y1), y2: onLeft(s.y2), ...(s.pts ? { pts: s.pts.map(([x, y]) => [x, onLeft(y)] as [number, number]) } : {}),
  }));
  return [...(host.shapes ?? []), ...moved];
}

/** One line when layers of a page still share a rectangle: a panel is opaque, so the lower one cannot be seen. */
export function coveredLayerNotice(panels: readonly { sourceFigureIds?: string[] }[], family: readonly OriginFigureEntry[]): string | null {
  const figs = panels.map((p) => family.find((e) => e.id === p.sourceFigureIds?.[0])?.figure);
  const under = figs.flatMap((low, i) => {
    const over = figs.slice(i + 1).filter((up) => low?.frame && up?.frame && framesCoincide(low.frame, up.frame)).at(-1);
    return over ? [`${layerName(over)} ${over.layers_joined ? "cover" : "covers"} ${layerName(low!)}`] : [];
  });
  return under.length ? `${figs[0]?.name || "this page"}: ${under.join(", ")}.` : null;
}

/** The plotted order of a layer split over its two Y scales: its second-scale bars first where Origin lists them before the lines, so
 *  the screen and the export paint the lines over them (both paint in plotted order). Any other pair keeps `yKeys`. */
export function barsBeneath(yKeys: number[], y2Keys: readonly number[], upper: OriginFigure | undefined): number[] {
  const under = !!upper?.second_y_pair && !!upper.bars_beneath_lines && (upper.curves ?? []).every((c) => c.plotType === "column");
  return under ? [...yKeys.filter((k) => y2Keys.includes(k)), ...yKeys.filter((k) => !y2Keys.includes(k))] : yKeys;
}
