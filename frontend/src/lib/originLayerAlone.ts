// One layer of an Origin page of several, drawn on its own, is not the page (F-1650).
//
// A page's series styles carry the page they came from (`originPt.page`, lib/originPageInfo.ts): its true size, its text
// sizes and the layer's frame on it. The figure export then draws the page at Origin's size with the axes where the
// frame stood. That is right while the plot IS the page. When the app shows one layer alone (a page it cannot lay out
// as panels, a layer with a plot range, a layer whose siblings did not resolve), the same request drew a small plot in
// a corner of an otherwise empty page, with text meant for a full figure printed over it, while the screen showed the
// layer filling its window.
//
// The rule, pure geometry over frames the file states (nothing is guessed): the plot is PART of its page when another
// layer of the page stands elsewhere on it, that is, when less than half of that layer's frame lies on a frame the plot
// draws. A layer on the same frame (a double-Y partner, a top-X layer, a hosted layer) or inside it (an inset) stands
// on the plot, so a page of those alone is still the whole page. A layer whose frame did not decode proves nothing and
// is not counted; a plot none of whose styles states a frame is left as it was.
//
// The mark (`OriginPageInfo.part`) rides the styles like the page itself, so it is saved with the project, follows the
// window to a window of its own, and is read in ONE place: `lib/originPageScale.ts` (the dialog's size, the request).
// Lazy only: the apply chunk imports it (store/originApplyTitle.ts).

import { area, isDegenerate, overlapArea, type FrameQuad } from "./frameGeometry";
import type { OriginFigure } from "./originFigureTypes";
import type { OriginPageInfo, SeriesStyle } from "./seriesStyleTypes";

/** A layer stands elsewhere on the page when less than this share of its frame lies on a frame the plot draws. */
export const ON_PLOT_SHARE = 0.5;

type Layer = Pick<OriginFigure, "frame" | "page" | "off_page">;

const quad = (f: readonly number[]): FrameQuad => ({ left: f[0], top: f[1], right: f[2], bottom: f[3] });

/** The layer's frame as fractions of its page, or null when either did not decode. */
function fractions(layer: Layer): FrameQuad | null {
  const { frame: f, page: p } = layer;
  if (!f || !p || !(p.width > 0) || !(p.height > 0)) return null;
  const q = { left: f.left / p.width, top: f.top / p.height, right: f.right / p.width, bottom: f.bottom / p.height };
  return isDegenerate(q) ? null : q;
}

/** The frames the plot's styles state (fractions of the page), each once. */
export function drawnFrames(styles: Record<number, SeriesStyle | undefined>): FrameQuad[] {
  const seen = new Map<string, FrameQuad>();
  for (const s of Object.values(styles)) {
    const f = s?.originPt?.page?.frame;
    if (f && f.length === 4 && !isDegenerate(quad(f))) seen.set(f.join(","), quad(f));
  }
  return [...seen.values()];
}

/** True when a layer of `family` (the page's layers) stands elsewhere on the page than every frame in `drawn`. */
export function partOfPage(drawn: readonly FrameQuad[], family: readonly Layer[]): boolean {
  if (!drawn.length) return false;
  return family.some((layer) => {
    const f = layer.off_page ? null : fractions(layer);
    return !!f && Math.max(...drawn.map((d) => overlapArea(f, d))) < ON_PLOT_SHARE * area(f);
  });
}

/** `styles` with every page marked `part` when the plot is not the whole of its page; null when there is nothing to mark. */
export function withLayerAlone(
  styles: Record<number, SeriesStyle>,
  family: readonly Layer[],
): Record<number, SeriesStyle> | null {
  if (!partOfPage(drawnFrames(styles), family)) return null;
  const out: Record<number, SeriesStyle> = {};
  for (const [key, s] of Object.entries(styles)) {
    const page: OriginPageInfo | undefined = s?.originPt?.page;
    out[+key] = page ? { ...s, originPt: { ...s.originPt, page: { ...page, part: true } } } : s;
  }
  return out;
}
