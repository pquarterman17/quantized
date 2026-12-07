// The page an imported single-panel Origin figure came from, kept on each of its series styles (F-530), as
// `SeriesStyle.originPt` keeps the sizes it scales: the same pattern, no new persisted field. Lazy only (the apply and
// the figure export read it).

import type { OriginFigure } from "./originFigureTypes";
import type { OriginPageInfo, SeriesStyle } from "./seriesStyleTypes";

/** The page's true size and its decoded text sizes, or null when its resolution did not decode (no export scales then). */
export function originPageInfo(fig: Pick<OriginFigure, "page" | "text_pt" | "frame">): OriginPageInfo | null {
  const p = fig.page;
  if (!p?.resx || !(p.width > 0) || !(p.height > 0)) return null;
  const w = p.width / p.resx;
  const h = p.height / (p.resy || p.resx);
  const text = fig.text_pt && Object.keys(fig.text_pt).length ? { text: fig.text_pt } : {};
  const f = fig.frame;
  const frame = f && f.right > f.left && f.bottom > f.top ? { frame: [f.left / p.width, f.top / p.height, f.right / p.width, f.bottom / p.height] as [number, number, number, number] } : {};
  return Number.isFinite(w) && Number.isFinite(h) ? { w, h, ...text, ...frame } : null;
}

/** `style` with its page: only a style that already has Origin's sizes (a plain line, markers) carries it. */
export function withOriginPage<T extends Partial<SeriesStyle> | null | undefined>(style: T, fig: Pick<OriginFigure, "page" | "text_pt" | "frame">): T {
  const page = style?.originPt ? originPageInfo(fig) : null;
  return page && style ? { ...style, originPt: { ...style.originPt, page } } : style;
}
