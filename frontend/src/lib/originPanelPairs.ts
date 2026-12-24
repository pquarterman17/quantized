// A double-Y pair INSIDE an Origin page of three or more layers whose curves come from different books (F-1545: PNR Graph14,
// nuclear profile on the left axis, the magnetic profiles of eight books on the right one). A panel draws one dataset, so the
// two layers used to stay two panels on one rectangle: the opaque upper one hid the lower one's curves, region bands and axis.
// Such a pair gets ONE overlay dataset, as a two-layer window does (`overlayDoubleYPair`): the lower layer's columns, then
// the upper layer's (`origin_overlay_y2`). `originSpatialPanels` then merges the two into one panel by its own rule.
// Lazy with the Origin apply (`store/originApplyPanels.ts`).

import type { OriginFigureEntry } from "./originFigures";
import { overlayDoubleYPair, overlayY2Columns } from "./originOverlayFigure";
import { framesCoincide } from "./originPanels";
import type { DataStruct, OriginFigure } from "./types";

const books = (f: OriginFigure): string[] => (f.curves ?? []).map((c) => c.book);
/** A layer that is no plain XY plot (a map, a violin, a pie, bars over text categories): it draws by its own reading. */
const special = (f: OriginFigure): boolean => !!(f.map ?? f.ternary ?? f.coordinates ?? f.stat_layer ?? f.pie ?? f.bar_categories);
const turned = (f: OriginFigure): boolean => !!(f as OriginFigure & { axes_exchanged?: boolean }).axes_exchanged;

/** `[lower, upper]` pairs of `family` that one panel can draw but no single book holds: the two-layer rule (one frame, one X
 *  range, two Y ranges, curves in both) with the X scale and direction of both axes alike, and no third layer on that frame. */
export function crossBookPairs(family: readonly OriginFigureEntry[]): [OriginFigureEntry, OriginFigureEntry][] {
  const out: [OriginFigureEntry, OriginFigureEntry][] = [];
  const sorted = [...family].sort((a, b) => (a.figure.layer ?? 1) - (b.figure.layer ?? 1));
  for (const low of sorted) {
    const here = sorted.filter((e) => e === low || (!!low.figure.frame && !!e.figure.frame && framesCoincide(low.figure.frame, e.figure.frame)));
    const pair = here[0] === low ? overlayDoubleYPair(here) : null;
    if (!pair) continue;
    const [a, b] = [pair[0].figure, pair[1].figure];
    if (special(a) || special(b) || a.x_log !== b.x_log || turned(a) !== turned(b)) continue;
    if (new Set([...books(a), ...books(b)]).size > 1) out.push(pair);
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

/** One line when layers of a page still share a rectangle: a panel is opaque, so the lower one cannot be seen. */
export function coveredLayerNotice(panels: readonly { sourceFigureIds?: string[] }[], family: readonly OriginFigureEntry[]): string | null {
  const figs = panels.map((p) => family.find((e) => e.id === p.sourceFigureIds?.[0])?.figure);
  const under = figs.flatMap((low, i) => {
    const over = figs.slice(i + 1).filter((up) => low?.frame && up?.frame && framesCoincide(low.frame, up.frame)).at(-1);
    return over ? [`layer ${over.layer ?? 1} covers layer ${low!.layer ?? 1}`] : [];
  });
  return under.length ? `${figs[0]?.name || "this page"}: ${under.join(", ")}. They have no shared axes to draw on.` : null;
}
