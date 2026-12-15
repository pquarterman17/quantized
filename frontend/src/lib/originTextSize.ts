// The size an imported Origin text is drawn at: FIXED, anchored to the app's own tick size (owner decision 2026-12-15, F-1210).
// Origin states every text in points of ITS page; drawn in proportion to the page a 30 pt note beside 32 pt ticks stood 4.5 times
// larger than the ticks on screen. Now every imported text is `base * clamp(pt / tickPt, RATIO_MIN, RATIO_MAX)`: its ratio to
// Origin's tick-number size as stored, at the app's tick size, whatever the page, the window or the export width. The clamp keeps a bad
// file from making huge or tiny text. The export's twin is `calc/figure_origin_text.py`; `tests/fixtures/wire/origin_text_size.json`
// pins both. A size the user set never comes through here.

/** A text's share of Origin's tick size is drawn within this range (under 0.6 it is unreadable beside the ticks, over 2.5 it does not fit its band). */
export const RATIO_MIN = 0.6;
export const RATIO_MAX = 2.5;
/** The tick numbers' size over the axis title's where the layer decoded no tick size (the median of the corpus: `calc/figure_origin_text.TICK_RATIO`). */
const TICK_RATIO = 0.9;

/** `pt` over Origin's tick size, clamped; 1 when either is unknown or not over 0 (the text then draws at the app's own tick size). A NaN or a missing
 *  size fails `r > 0`; an infinite one ends at the clamp. */
export const ratioOf = (pt: number | undefined, tick: number | undefined): number => {
  const r = (pt as number) / (tick as number);
  return r > 0 ? Math.min(RATIO_MAX, Math.max(RATIO_MIN, r)) : 1;
};

type PageText = { tick?: number; x_title?: number; y_title?: number; y2_title?: number };

/** Origin's tick size on a page: the decoded one, else the axis title's times 0.9 (NaN when neither: `ratioOf` then draws at the app's own size). */
export const tickOf = (t: PageText | null | undefined): number => t?.tick || ((t?.x_title ?? t?.y_title ?? t?.y2_title) ?? NaN) * TICK_RATIO;

/** The ratio of an imported note (its `look`: `pt` its size, `tk` the page's tick size, else `tp` the axis title's) or undefined for a note that is not
 *  an Origin note (a size the user set, a plain note). A note saved before `tk` existed has the title's size: its tick size is that times 0.9; with neither it
 *  draws at the tick size itself. */
export const noteRatio = (look: { pt?: number; fw?: number; tk?: number; tp?: number } | undefined): number | undefined =>
  look && (look.pt as number) > 0 && (look.fw || look.tk || look.tp) ? ratioOf(look.pt, look.tk || (look.tp ?? NaN) * TICK_RATIO) : undefined;

/** The axis-title ratio of an imported page (the first series style that kept its page, `lib/originPageInfo.ts`), or undefined for a plot that is not from Origin. */
export function pageTitleRatio(styles: readonly ({ originPt?: { page?: { text?: PageText } } } | undefined)[] | undefined): number | undefined {
  const t = styles?.find((s) => s?.originPt?.page?.text)?.originPt?.page?.text;
  return t?.x_title ?? t?.y_title ? ratioOf(t.x_title ?? t.y_title, tickOf(t)) : undefined;
}
