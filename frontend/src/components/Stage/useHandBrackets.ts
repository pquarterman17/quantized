// The brackets placed by hand over the automatic ones (plan item 53, S25): reads `marks.sigHand` (validated here, where it is read), lays the
// brackets out with the automatic ones (`statHandLayout`) and stamps the result on the draw, so the canvas paints it and the export posts it.
// With no hand bracket the state is returned as it came (the same object: a plot nobody touched is drawn exactly as before).

import { useMemo } from "react";

import { cleanSigHand } from "../../lib/sigHand";
import type { StatComparisonsParams, StatComparisonsState } from "./useStatComparisons";
import { isCategorical } from "./statCompareLayout";
import { applyHand } from "./statHandLayout";
import type { StatDrawData } from "./statRender";

/** Why hand brackets cannot be drawn on this plot, or null. */
export function handRefusal(p: Pick<StatComparisonsParams, "faceted" | "draw" | "barSeries" | "barStack" | "groupCol">): string | null {
  const d = p.draw;
  if (p.faceted) return "Hand brackets are not drawn on faceted plots (each panel is its own plot)";
  if (d?.mode === "bar" && (p.barStack || p.barSeries !== 1 || p.groupCol == null || !!d.valueRange)) {
    return "Bar brackets need grouped bars, one series, a group column and an automatic value range";
  }
  return null;
}

export function useHandBrackets(auto: StatComparisonsState, p: StatComparisonsParams): StatComparisonsState {
  const raw = p.marks.sigHand;
  const look = p.marks.sigLook;
  const lookKey = JSON.stringify(look ?? null);
  const rawKey = JSON.stringify(raw ?? null);
  const refusal = handRefusal({ ...p, draw: auto.draw });
  return useMemo<StatComparisonsState>(() => {
    const hand = cleanSigHand(raw);
    const d = auto.draw;
    if (!hand.length || !isCategorical(d)) return auto;
    if (refusal) return { ...auto, error: auto.error ?? refusal };
    const { marks, skipped } = applyHand(d, d.comparisons ?? null, hand, look);
    // an Origin page's fixed value range holds the brackets outside the window; it grows to take them, as for the automatic ones
    const [lo, hi] = d.mode !== "bar" && d.view?.y ? d.view.y : [NaN, NaN];
    const grown = Number.isFinite(marks.top) && marks.top > hi;
    const view = grown && d.mode !== "bar" ? { view: { ...d.view, y: [lo, marks.top] as [number, number] } } : {};
    const draw = { ...d, comparisons: marks, ...view } as StatDrawData;
    const why = skipped ? `${skipped} hand bracket${skipped === 1 ? "" : "s"} not drawn: a group ${skipped === 1 ? "it names is" : "they name are"} not on the graph` : null;
    return { ...auto, draw, error: auto.error ?? why, note: auto.note };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, rawKey, lookKey, refusal]);
}
