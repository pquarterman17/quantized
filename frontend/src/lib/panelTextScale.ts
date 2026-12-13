// A page's free text shrinks with the page's band scale, as its axis titles do (`lib/panelBandScale.ts`). The band rule shrinks the tick
// numbers, axis titles, legend and markers of a small multi-panel page by one scale `s`; a free note and a page label are text of the
// same page, and at full size on a shrunken frame they ran over the panel's edge, over a neighbour and over the strip titles of the row
// above. One rule for both: every size is multiplied by `s` (a note with no size of its own: its base size). `s` is
// never under `BAND_FLOOR`, so the text stays readable. The export's twin is `calc/figure_page_text_scale.py`; both read
// `tests/fixtures/wire/page_text_scale.json`.
import type { BandPlan } from "./panelBandScale";
import type { Annotation } from "./plotDecorTypes";

/** The scale the page's free text takes: the plan's, or 1 for a page that needed none. */
export const pageTextScale = (plan: Pick<BandPlan, "scale"> | null | undefined): number => (plan && plan.scale < 1 ? plan.scale : 1);

/** `notes` for a panel of a page at band scale `s`: a note's own size is multiplied by `s`; a note with none takes `bandScale: s` (the base size
 *  times it, and an Origin note's floor `max(base, pt * plotWidth / fw)` shrinks the same way: Graph54's six-point notes on a 100 px plot stood
 *  at the 13 px floor beside 8 px tick numbers). A size is never set on an imported note, which would turn off its keep-in-frame
 *  (`annotationLayout`). The input itself when `s` is 1. */
export function scaledNotes(notes: readonly Annotation[] | undefined, s: number): readonly Annotation[] | undefined {
  if (!notes || !(s < 1)) return notes;
  return notes.map((a) => (a.size ? { ...a, size: a.size * s } : { ...a, bandScale: s } as Annotation));
}
