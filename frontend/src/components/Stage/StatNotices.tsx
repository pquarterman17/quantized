// The focused Statistics stage's notices: the one-line facts a plot owes the reader (a note from the draw, what the plot cannot
// show, what the stage did on its own), some with the one click that changes it. They sit in a band UNDER the plot, which the
// plot gives up (`onRoom`), so a note never covers the category labels or the axis title above it.
//
//  - "X column 'Ctrl' is not drawn" + "Plot it as a group": a plain sheet's first numeric column became X (`statXColumnNote`).
//  - "Summed 'Count': every category appears once" + "Count rows": the Pareto of a tallied sheet (`statParetoAuto`).
import { useLayoutEffect, useRef } from "react";

import type { Dataset } from "../../lib/types";
import { Button } from "../primitives";
import { xColumnNote, xColumnOffer } from "./statXColumnNote";
import type { StatStageState } from "./useStatStageTypes";

interface Props {
  st: StatStageState;
  /** The dataset the stage reads (its text columns included). */
  ds: Dataset | null;
  hasXBreaks: boolean;
  xBreakText: string;
  insetWhy: string | null;
  starsNote: string | null;
  /** Space the summary dock takes on the right, and the footnote strip under the plot, px. */
  right: number;
  foot: number;
  /** The band's height, px (0: no notice): the plot ends above it. */
  onRoom: (px: number) => void;
}

export default function StatNotices({ st, ds, hasXBreaks, xBreakText, insetWhy, starsNote, right, foot, onRoom }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const offer = st.hasData && !st.error ? xColumnOffer(ds, st.mode, st.groupCol, st.plotted, st.dist2.extra) : null;
  const summed = st.mode === "pareto" && st.dist2.paretoAuto === true ? st.columns.find((c) => c.index === st.valueCol)?.label ?? "the value column" : null;
  const any = !!(st.note || st.groupNotice || hasXBreaks || insetWhy || starsNote || offer || summed);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return onRoom(0);
    const measure = () => onRoom(Math.ceil(el.getBoundingClientRect().height) + 20);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [any, onRoom, st.note, offer?.name, summed]);
  if (!any) return null;
  return (
    <div
      ref={ref}
      className="qzk-glass qzk-readout"
      style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", maxWidth: "70%", bottom: foot + 8, right: 12 + right }}
    >
      {st.note && <div>{st.note}</div>}
      {offer && (
        <div role="note" data-testid="stat-x-column-note" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {xColumnNote(offer.name)}
          <Button
            size="sm"
            title="Draw the sheet's X column as the first group. The 'X column box' checkbox takes it out again; undo restores the plot as it was"
            onClick={() => st.setDist2Extra({ xBox: offer.box })}
          >
            Plot it as a group
          </Button>
        </div>
      )}
      {summed && (
        <div role="note" data-testid="stat-pareto-auto-note" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {`Summed '${summed}': every category appears once, so the bars are its totals`}
          <Button size="sm" title="Count the rows of each category instead (every bar would be 1)" onClick={() => st.setDist2({ paretoSum: false })}>
            Count rows
          </Button>
        </div>
      )}
      {hasXBreaks && <div role="note" data-testid="stat-x-break-note">{xBreakText}</div>}
      {insetWhy && <div role="note" data-testid="stat-inset-note">{insetWhy}</div>}
      {starsNote && <div role="note" data-testid="stat-stars-note">{starsNote}</div>}
      {/* One line; the per-level breakdown (dropped rows per level) is its tooltip. */}
      {st.groupNotice && (
        <div data-testid="stat-group-notice" title={st.groupNotice.detail}>
          {st.groupNotice.line}
        </div>
      )}
    </div>
  );
}
