// An imported Origin page at ANY export size (F-470 to F-479): the frontend side of `calc/figure_page_scale.py`.
//
// Origin's sizes are points of ITS page. The backend multiplies every one of them by `f = refFrac * width / refWidthIn`
// (the page export's width over Origin's true width), so the exported page is Origin's page at any size. This module
// decides what the backend is told: which reference extent the export reproduces (`originPageRef`), which fields of a
// series are still Origin's (`withOriginSized`: an edit replaces the imported value and the size is then the user's), and
// which size of text the export would come out at (`smallestTextPt`, the dialog's warning). Marks and lines follow the page by `f`;
// TEXT is fixed (`lib/originTextSize.ts`, owner 2026-12-15).
//
// Lazy only: the page export and its dialog import it, never an eager module.

import type { PagePanelSpec } from "./api/figurePage";
import type { FigureSpec } from "./api/figures";
import type { ExportSeriesStyle } from "./exportStyles";
import type { SpatialPanel } from "./multipanel";
import { readNoteLook } from "./objectLookRead";
import { ratioOf, tickOf } from "./originTextSize";
import { pageValidRects } from "./panelLayout";
import { defaultPageSetup, fromInches, toInches } from "./pageGeometry";
import type { PageSetup, PageUnit } from "./pagesetup";
import type { Annotation, SeriesStyle, Shape } from "./types";
import type { OriginPageInfo } from "./seriesStyleTypes";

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
    ...(o.markerEdgeWidth != null && style.markerEdgeWidth === o.markerEdgeWidth ? ["marker_edge_width"] : []),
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

/** The preset's tick size, points: the figure style an export starts from (`calc.figure_styles` "default") is what the fixed text is anchored to. */
export const EXPORT_TICK_PT = 10;

/** The smallest text of the export, in points: text is FIXED (`lib/originTextSize.ts`), the export's tick size times the smallest ratio to Origin's tick size of
 *  the decoded axis titles, legend and ticks and every note that still has Origin's size. Null when nothing is decoded. */
export function smallestTextPt(panels: readonly SpatialPanel[], basePt = EXPORT_TICK_PT): number | null {
  const ratios: number[] = [];
  for (const p of panels) {
    const tick = tickOf(p.originText);
    if (tick === undefined) continue;
    ratios.push(...Object.values(p.originText ?? {}).filter((s) => s > 0).map((s) => ratioOf(s, tick)));
    for (const a of p.annotations ?? []) if (readNoteLook(a.look)?.pt && !a.size) ratios.push(ratioOf(readNoteLook(a.look)!.pt, tick));
  }
  return ratios.length ? Math.min(...ratios) * basePt : null;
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

/** The page any series style of the plot carries (`lib/originPageInfo.ts` put it there at the import). */
export function originPageOf(own: Record<number, SeriesStyle>): OriginPageInfo | null {
  const pages = Object.values(own).flatMap((s) => (s?.originPt?.page ? [s.originPt.page] : []));
  // a double-Y page's layers each state their own titles: the page's text is all of them (the first to state a size wins)
  const text = Object.assign({}, ...pages.map((p) => p.text ?? {}).reverse());
  // one layer of a page of several drawn alone (lib/originLayerAlone.ts): every style of the plot says so, or none
  const part = pages.some((p) => p.part) ? { part: true as const } : {};
  return pages.length ? { ...pages[0], ...(Object.keys(text).length ? { text } : {}), ...part } : null;
}

/** The page the plot IS: `originPageOf`, or null for one layer of a page of several drawn on its own (F-1650). Such a plot
 *  has no page size of Origin's: a size dialog opens at the preset's, and the export fills the figure as the screen does. */
export function originWholePageOf(own: Record<number, SeriesStyle>): OriginPageInfo | null {
  const o = originPageOf(own);
  return o && !o.part ? o : null;
}

/** The page an imported single-panel Origin figure opens with in a size dialog: its true size in inches (null = not Origin's). */
export function originSeedPage(own: Record<number, SeriesStyle>): PageSetup | null {
  const o = originWholePageOf(own);
  return o ? { ...defaultPageSetup(), width: o.w, height: o.h, unit: "in", aspectDerived: true } : null;
}

/** The window's page after the size dialog of an Origin page opened at `seed`: still Origin's own size (nothing typed) = no
 *  page of the window (null: the export keeps Origin's size and shape); else the typed size, the other side following Origin's shape. */
export function originPageFromFields(v: Record<string, unknown>, seed: PageSetup): PageSetup | null {
  const { w, h } = chosenPageSize(seed, v);
  if (Math.abs(w - seed.width) < 1e-6 && Math.abs(h - seed.height) < 1e-6) return null;
  const unit = (v.unit as PageUnit | undefined) ?? "in";
  return { ...seed, width: fromInches(w, unit), height: fromInches(h, unit), unit, aspectDerived: false };
}

/** The wire styles of a SINGLE figure with `origin_sized` set: a field is Origin's while the wire entry still holds the
 *  imported value its plot style keeps (`originPt`), so a width the user typed in the Figure Builder (a pinned entry) or on
 *  the plot is drawn as typed. Entries align with `plotted`. */
function sizedEntries(
  styles: NonNullable<FigureSpec["series_styles"]>,
  plotted: readonly number[],
  own: Record<number, SeriesStyle>,
): NonNullable<FigureSpec["series_styles"]> {
  return styles.map((entry, i) => {
    const o = own[plotted[i]]?.originPt;
    const e = entry as Record<string, unknown> | null;
    if (!e || !o) return entry;
    const keys = [
      ...(o.width != null && e.width === o.width ? ["width"] : []),
      ...(o.markerSize != null && e.marker_size === o.markerSize ? ["marker_size"] : []),
      ...(o.markerEdgeWidth != null && e.marker_edge_width === o.markerEdgeWidth ? ["marker_edge_width"] : []),
    ];
    return keys.length ? ({ ...e, origin_sized: keys } as typeof entry) : entry;
  });
}

/** The notes of the request with the size an Origin import decoded (`Annotation.look.pt`, points of its page) marked as Origin's
 *  (`origin_pt`): drawn times the page scale, unless the user sized the note (its `size` is then in the request already). Matched
 *  by position and text, since a request's notes are the view's minus the ones without a position. */
function sizedNotes(
  wire: NonNullable<NonNullable<FigureSpec["overrides"]>["annotations"]>,
  notes: readonly Annotation[],
): NonNullable<NonNullable<FigureSpec["overrides"]>["annotations"]> {
  return wire.map((w) => {
    const a = notes.find((n) => n.x === w.x && n.y === w.y && n.text === w.text);
    const pt = readNoteLook(a?.look)?.pt;
    return !w.size && pt && !a?.size ? ({ ...w, size: pt, origin_pt: true } as typeof w) : w;
  });
}

/** The drawn lines of the request whose width is still Origin's (`Shape.originWidth`) marked `origin_pt`: they follow the page
 *  as the curves do. Matched by kind and ends, since the request holds the view's shapes minus the ones without a place. */
function sizedShapes(
  wire: NonNullable<NonNullable<FigureSpec["overrides"]>["shapes"]>,
  shapes: readonly Shape[],
): NonNullable<NonNullable<FigureSpec["overrides"]>["shapes"]> {
  return wire.map((w) => {
    const s = shapes.find((v) => v.kind === w.kind && v.x1 === w.x1 && v.y1 === w.y1 && v.x2 === w.x2 && v.y2 === w.y2);
    return s?.originWidth != null && w.width === s.originWidth ? ({ ...w, origin_pt: true } as typeof w) : w;
  });
}

/** Whether a window page still has the app's default margins: a page made by typing a size brings them, and they must not
 *  push an Origin figure's axes away from where its page has them. Margins the user set are kept. */
function defaultMargins(ps: PageSetup): boolean {
  const d = defaultPageSetup();
  return (["left", "right", "top", "bottom"] as const).every((k) => Math.abs(toInches(ps.margins[k], ps.unit) - toInches(d.margins[k], d.unit)) < 1e-6);
}

/** `spec` of an imported single-panel Origin figure with the page it came from: `origin_page`, the series sizes that are still
 *  Origin's, and, when the window has no page of its own, the page's true size as the figure's size (the user's own page
 *  setup wins). A plot that is not from Origin (no series carries a page) comes back as it is. One layer of a page of several
 *  drawn on its own (`part`) sends no size and no frame: it fills the figure as it fills the window, at Origin's sizes as stated. */
export function withOriginFigure(
  spec: FigureSpec,
  own: Record<number, SeriesStyle>,
  plotted: readonly number[],
  notes: readonly Annotation[] = [],
  shapes: readonly Shape[] = [],
  pageSetup: PageSetup | null = null,
): FigureSpec {
  const page = spec.facets || spec.group_col != null || spec.encoding ? null : originPageOf(own);
  if (!page) return spec;
  const { page_pad, ...overrides } = spec.overrides ?? {};
  // one layer of a page of several, alone: no place on the page and no size of Origin's (F-1650); `alone` tells the backend
  const frame = page.part ? undefined : page.frame;
  const pad = page_pad && !(frame && pageSetup && defaultMargins(pageSetup)) ? { page_pad } : {};
  const size = !page.part && spec.width_in == null && spec.height_in == null ? { width_in: page.w, height_in: page.h } : {};
  return {
    ...spec,
    ...size,
    ...(spec.series_styles ? { series_styles: sizedEntries(spec.series_styles, plotted, own) } : {}),
    ...(spec.overrides ? { overrides: {
      ...overrides,
      ...pad,
      ...(spec.overrides.annotations ? { annotations: sizedNotes(spec.overrides.annotations, notes) } : {}),
      ...(spec.overrides.shapes ? { shapes: sizedShapes(spec.overrides.shapes, shapes) } : {}),
    } } : {}),
    origin_page: { ref_width_in: page.w, ref_frac: 1, ...(page.text ? { text: page.text as Record<string, number> } : {}), ...(frame ? { frame } : {}), ...(page.part ? { alone: true } : {}) },
  };
}
