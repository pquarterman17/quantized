// An imported Origin page at ANY export size (F-470 to F-479): the frontend side of `calc/figure_page_scale.py`.
//
// Origin's sizes are points of ITS page. The backend multiplies every one of them by `f = refFrac * width / refWidthIn`
// (the page export's width over Origin's true width), so the exported page is Origin's page at any size. This module
// decides what the backend is told: which reference extent the export reproduces (`originPageRef`), which fields of a
// series are still Origin's (`withOriginSized`: an edit replaces the imported value and the size is then the user's), and
// which size of text the export would come out at (`smallestTextPt`, the dialog's warning).
//
// Lazy only: the page export and its dialog import it, never an eager module.

import type { PagePanelSpec } from "./api/figurePage";
import type { ExportSeriesStyle } from "./exportStyles";
import type { SpatialPanel } from "./multipanel";
import { pageValidRects } from "./panelLayout";
import { toInches } from "./pageGeometry";
import type { PageUnit } from "./pagesetup";
import type { SeriesStyle } from "./types";

/** Text below this many points is hard to read; the dialog warns, nothing is enlarged silently (`calc.figure_page_scale`). */
export const SMALL_TEXT_PT = 5;

/** What the export reproduces: `refWidthIn` is its width in inches on Origin's page, `refFrac` its share of the export's width. */
export interface OriginPageRef {
  refWidthIn: number;
  refFrac: number;
}

/** The page's true width in inches when every panel states it (and the same one), else null: no export then scales anything. */
export function originWidthIn(panels: readonly SpatialPanel[]): number | null {
  const w = panels[0]?.originWidthIn;
  return w != null && w > 0 && panels.every((p) => p.originWidthIn === w) ? w : null;
}

const extent = (rects: readonly { left: number; width: number }[]): number =>
  Math.max(...rects.map((r) => r.left + r.width)) - Math.min(...rects.map((r) => r.left));

/** The reference of an export of `panels` as Origin placed them (`original`) drawn at `placed` positions (the same panels
 *  on the figure; the page export passes the panels twice). "Export page": the whole page (`refFrac` 1). "Export figure"
 *  lays the frames out on a figure of its own, so the reference is the frames' bounding box: its width on Origin's page
 *  and its share of the figure. Null when the page's size or a position did not decode. */
export function originPageRef(
  original: readonly SpatialPanel[],
  placed: readonly SpatialPanel[] | null,
): OriginPageRef | null {
  const trueIn = originWidthIn(original);
  const rects = trueIn != null ? pageValidRects(original) : null;
  if (trueIn == null || !rects) return null;
  if (!placed) return { refWidthIn: trueIn, refFrac: 1 };
  const put = pageValidRects(placed);
  if (!put) return null;
  return { refWidthIn: extent(rects) * trueIn, refFrac: extent(put) };
}

/** The export's scale for a figure `widthIn` wide (the formula of `calc.figure_page_scale.PageScale.factor`). */
export const originFactor = (ref: OriginPageRef, widthIn: number): number => (ref.refFrac * widthIn) / ref.refWidthIn;

/** The fields of `style` that are still Origin's: equal to the imported value its `originPt` keeps. */
export function originSizedKeys(style: SeriesStyle | undefined): string[] {
  const o = style?.originPt;
  if (!style || !o) return [];
  return [
    ...(o.width != null && style.width === o.width ? ["width"] : []),
    ...(o.markerSize != null && style.markerSize === o.markerSize ? ["marker_size"] : []),
  ];
}

/** `styles` (one per plotted channel, in order) with the list of Origin's fields on each. */
export function withOriginSized(
  styles: (ExportSeriesStyle | null)[],
  plotted: readonly number[],
  own: Record<number, SeriesStyle>,
): (ExportSeriesStyle | null)[] {
  return styles.map((spec, i) => {
    const keys = originSizedKeys(own[plotted[i]]);
    return spec && keys.length ? ({ ...spec, origin_sized: keys } as ExportSeriesStyle) : spec;
  });
}

/** The panel's Origin text sizes for the wire (`PagePanelSpec.origin_text`), or nothing. */
export const originTextWire = (p: SpatialPanel): Pick<PagePanelSpec, "origin_text"> =>
  p.originText && Object.keys(p.originText).length ? { origin_text: p.originText as Record<string, number> } : {};

/** The smallest text of the export, in points at `widthIn`: the decoded axis titles, the legend, the ticks (the title's size)
 *  and every note that still has Origin's size. Null when nothing is decoded. */
export function smallestTextPt(panels: readonly SpatialPanel[], ref: OriginPageRef, widthIn: number): number | null {
  const f = originFactor(ref, widthIn);
  const sizes: number[] = [];
  for (const p of panels) {
    sizes.push(...Object.values(p.originText ?? {}));
    for (const a of p.annotations ?? []) if (a.look?.pt && !a.size) sizes.push(a.look.pt);
  }
  const valid = sizes.filter((s) => s > 0);
  return valid.length ? Math.min(...valid) * f : null;
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** The page size the dialog's answers mean, in inches. Its width and height open at Origin's `size`; a side that is blank or
 *  still holds that number follows the other side, so typing a column width alone keeps Origin's shape. A user who types
 *  both gets both. Neither typed = Origin's size (its numbers in the chosen unit). */
export function chosenPageSize(size: { width: number; height: number }, v: Record<string, unknown>): { w: number; h: number } {
  const unit = (v.unit as PageUnit | undefined) ?? "in";
  const read = (key: "width" | "height"): number | null => {
    const n = v[key] === "" || v[key] == null ? NaN : Number(v[key]);
    return n > 0 && Number.isFinite(n) && n !== r3(size[key]) ? toInches(n, unit) : null;
  };
  const [w, h] = [read("width"), read("height")];
  const shape = size.height / size.width;
  if (w != null) return { w, h: h ?? w * shape };
  if (h != null) return { w: h / shape, h };
  const blank = v.width === "" || v.width == null;
  return unit === "in" || blank ? { w: size.width, h: size.height } : { w: toInches(size.width, unit), h: toInches(size.height, unit) };
}
