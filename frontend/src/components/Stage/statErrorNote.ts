// Which error bar a categorical stat figure shows, said on the figure (P2.6
// box 1): "Error bars: SD" / "SE of the mean" / "95% CI of the mean"
// (`lib/statMarks.errorBarNote`, one text). The stage shows it as a footnote
// under the plot and the export carries the SAME string as its `error_note`
// footnote line, so a figure never leaves with whiskers nobody can read.
//
// The note appears exactly when at least one error bar is DRAWN, by the same
// predicates the painters use (`statDrawMarks.summaryErrorBounds` for the
// mean marker of box / strip / violin — violin's since P2.6's second pass —
// and `barErrorHalf` for bars) — no note for bars that are all below n = 2,
// for a median / no summary marker, or for "none". There is no separate
// toggle: the note's opt-out is the error bars' own "none".

import { notchFolds } from "../../lib/boxGlyph";
import { lookOf } from "../../lib/boxLook";
import { boxRuleNote } from "../../lib/boxRule";
import { errorBarNote } from "../../lib/statMarks";
import { barErrorHalf, drawMarks, summaryErrorBounds } from "./statDrawMarks";
import { isPlainDraw } from "./statDrawKinds";
import { scaleNote } from "./statScaleNote";
import type { StatDrawData } from "./statRender";
import type { FacetDraw } from "./useStatStageCompute";

/** Whether `d` paints at least one error bar. */
export function drawsErrorBars(d: StatDrawData | null): boolean {
  if (!d) return false;
  if (d.mode === "box" || d.mode === "strip" || d.mode === "violin") {
    const m = drawMarks(d);
    return (d.boxes ?? []).some((b) => summaryErrorBounds(b, m) !== null);
  }
  if (d.mode !== "bar") return false;
  const m = drawMarks(d);
  return d.data.groups.some((g) => {
    // Stacked: one whisker per category, on the top segment (statRenderBar).
    const whiskered = d.stacked ? g.series.slice(-1) : g.series;
    return whiskered.some((s) => (d.stacked || Number.isFinite(s.mean)) && Number.isFinite(barErrorHalf(d, s, m)));
  });
}

/** The error-bar footnote of a flat draw or a facet grid (whose panels share one error-bar kind), or null when no bar is drawn. */
function errorBarFootnote(draw: StatDrawData | null, facets: readonly FacetDraw[] | null): string | null {
  const shown = facets ? facets.map((f) => f.draw).find(drawsErrorBars) : drawsErrorBars(draw) ? draw : null;
  if (!shown || isPlainDraw(shown)) return null;
  const column = shown.mode === "bar" ? shown.data.errorColumn ?? null : null;
  return errorBarNote(drawMarks(shown).errorBars, column, drawMarks(shown).ciLevel);
}

/** The footnote of a box's non-default rule ("Whiskers: mean +/- 1 x SD."), null for the default or a mode with no box. */
function boxRuleFootnote(draw: StatDrawData | null, facets: readonly FacetDraw[] | null): string | null {
  const shown = facets ? facets[0]?.draw : draw;
  return shown && !isPlainDraw(shown) && shown.mode !== "bar" ? boxRuleNote(drawMarks(shown).boxRule) : null;
}

/** Where a notched box's notch passes its quartiles the outline folds over itself, as matplotlib draws it; the figure says so. */
function notchFootnote(draw: StatDrawData | null, facets: readonly FacetDraw[] | null): string | null {
  if (facets || !draw || isPlainDraw(draw) || draw.mode !== "box") return null;
  const looks = drawMarks(draw).boxLooks;
  const folded = draw.boxes.filter((b) => lookOf(looks, b.label)?.style === "notched" && notchFolds(b)).length;
  return folded ? `Notches fold where they pass the quartiles (${folded} of ${draw.boxes.length} boxes).` : null;
}

/** The figure's footnote: which error bar is drawn and, for a box, which quartile / whisker rule (one text, screen and export). */
export function figureErrorNote(draw: StatDrawData | null, facets: readonly FacetDraw[] | null): string | null {
  const drawn = facets ? facets.map((f) => f.draw) : [draw];
  return [errorBarFootnote(draw, facets), boxRuleFootnote(draw, facets), notchFootnote(draw, facets), scaleNote(drawn)].filter((t) => t).join(" ") || null;
}
