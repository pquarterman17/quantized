// The Stage export's "auto" legend lands where the screen put it (plot audit
// round 4). An auto legend with up to eight series sits inside the frame in
// the corner `lib/legendAutoPlace` picked (the stage's `data-lc`); the export
// sent `loc: "auto"`, which matplotlib resolves as "best" over its own nine
// candidate spots. Measured on an eight-species SIMS profile: the screen drew
// the legend bottom right, the PDF centre left. The export of the focused
// Stage now names the corner the screen shows. Past eight series both sides
// already agree on "outside right", so that case is left alone, as is every
// fixed or dragged position. Imported only by the lazily loaded export path.

import type { FigureSpec } from "./api/figures";
import { focusedDoc, trackedDocs } from "./focusedDoc";
import { legendPosToLoc } from "./figureOverrides";

const CORNERS = ["ne", "nw", "se", "sw"] as const;
type Corner = (typeof CORNERS)[number];
/** The edge-centre spots the screen may pick when every corner is crossed (lib/legendCenterPlace). */
const CENTER_LOC: Record<string, string> = { nc: "upper center", sc: "lower center", er: "center right", el: "center left" };

/** `spec` with an "auto" legend pinned to the corner the focused Stage draws
 *  its in-frame auto legend in; `spec` itself when there is none to read. */
export function withLiveLegendCorner(spec: FigureSpec, root?: ParentNode): FigureSpec {
  const legend = spec.overrides?.legend;
  if (!legend || legend.loc !== "auto") return spec;
  // Figures audit #12, two fixes. The stage that DRAWS an auto legend (the
  // focused XY Stage — the first `.qzk-stage` in the DOM can be a background
  // Statistics window's), and its corner re-resolved for the data as it is
  // now (`data-lc-fresh`), not the sticky on-screen pick, which can still be
  // the corner chosen for the first draw.
  // The Stage may be in a window of its own: the document the user is in first, then the others (plans/MULTI_WINDOW_PLAN.md step 5b).
  const roots: ParentNode[] = root ? [root] : [focusedDoc(), ...trackedDocs()];
  const stage = roots
    .flatMap((r) => [...r.querySelectorAll<HTMLElement>(".qzk-stage")])
    .find((el) => el.querySelector(":scope > .qzk-legend.auto"));
  const lc = stage?.dataset.lcFresh ?? stage?.dataset.lc;
  const loc = lc && CENTER_LOC[lc] ? CENTER_LOC[lc] : CORNERS.includes(lc as Corner) ? legendPosToLoc(lc as Corner) : null;
  if (!stage || !loc) return spec;
  return { ...spec, overrides: { ...spec.overrides, legend: { ...legend, loc } } };
}
