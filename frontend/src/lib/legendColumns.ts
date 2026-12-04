// A legend's rows split into columns when its look asks for them (`PlotView.legendLook.columns` / `oneRow`): one `.qzk-legend-col` per
// column, the rows divided as matplotlib divides them (`legendColumnSizes`: the first columns take the extra rows). Lives in the marks
// chunk with the rest of the look, so the legend's own bundle pays nothing for it; no JSX here (a lib module).
import { createElement as h, Fragment, type ReactNode } from "react";

import { legendColumnSizes } from "./legendLookCss";
import { readLegendLook } from "./legendLookRead";

/** `rows` in `sizes.length` columns, `sizes[k]` rows in column k. */
export function splitColumns(rows: readonly ReactNode[], sizes: readonly number[]): ReactNode {
  let at = 0;
  return h("div", { className: "qzk-legend-cols" }, ...sizes.map((n, k) => {
    const col = rows.slice(at, at + n);
    at += n;
    return h("div", { className: "qzk-legend-col", key: k }, h(Fragment, null, ...col));
  }));
}

/** The rows of a legend as the screen shows them: split into columns when `look` asks, else as they are. Absent rows (null, false) are not rows. */
export function inColumns(look: unknown, rows: readonly ReactNode[]): ReactNode {
  const shown = rows.filter((r) => r !== null && r !== undefined && r !== false);
  const sizes = legendColumnSizes(readLegendLook(look), shown.length);
  return sizes ? splitColumns(shown, sizes) : shown;
}
