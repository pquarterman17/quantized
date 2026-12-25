// The layers of an Origin page that the view does not show, by number and by curve. A layer missing without a word reads as "Origin
// drew nothing more": the notice names each one and says why.
//
// LAZY: only the lazy Origin apply imports this.

import { isTextOnly } from "./originFigures";
import type { OriginFigure } from "./types";

type Layer = Pick<OriginFigure, "layer" | "layers_joined" | "curves">;

const and = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** "layer 2", or "layers 2 and 4" for layers read as one (lib/originSharedAxes). */
export function layerName(fig: Layer): string {
  const all = fig.layers_joined ?? [fig.layer ?? 1];
  return `${all.length > 1 ? "layers" : "layer"} ${and(all.map(String))}`;
}

const MOST = 3; // curve names per layer

function curveNames(fig: Layer): string {
  const names = (fig.curves ?? []).map((c) => (c.book ? `${c.book} column ${c.y}` : c.y));
  return names.length > MOST ? `${names.slice(0, MOST).join(", ")} and ${names.length - MOST} more` : names.join(", ");
}

/** Layers left out because their frame already shows two Y axes; null when there is none. `figs` in layer order. */
export function tooManyAxesNotice(page: string, figs: Layer[]): string | null {
  if (!figs.length) return null;
  const each = figs.map((f) => `${layerName(f)}${curveNames(f) ? ` (${curveNames(f)})` : ""}`);
  return `${page || "This page"}: ${and(each)} ${figs.length > 1 || (figs[0].layers_joined?.length ?? 0) > 1 ? "are" : "is"} not drawn. The frame has more Y axes than this view can show. ▣ on the Library row shows Origin's saved picture.`;
}

/** What the importer could not read of the page's layers `figs`: whole layers (F-1669), the color map of a layer whose curves are drawn,
 *  and layers that are only text labels (F-1675). */
export function notReadNotices(page: string, figs: OriginFigure[]): string[] {
  const at = page || "This page";
  const gone = [...new Set(figs.flatMap((f) => f.layers_not_read ?? []))].sort((a, b) => a - b);
  const maps = figs.filter((f) => f.map_plot_not_decoded).map((f) => f.layer ?? 1);
  const text = figs.filter(isTextOnly).map((f) => f.layer ?? 1);
  return [
    ...(text.length ? [`${at}: ${layerName({ layers_joined: text })} ${text.length > 1 ? "hold" : "holds"} only text labels, which this app does not draw.`] : []),
    ...(gone.length ? [`${at}: ${layerName({ layers_joined: gone })} could not be read from the file and ${gone.length > 1 ? "are" : "is"} not drawn.`] : []),
    ...(maps.length ? [`${at}: the color map${maps.length > 1 ? "s" : ""} of ${layerName({ layers_joined: maps })} could not be read from the file and ${maps.length > 1 ? "are" : "is"} not drawn.`] : []),
  ];
}
