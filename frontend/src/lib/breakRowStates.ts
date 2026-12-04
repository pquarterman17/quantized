// Row states (G24, "Use row states") on the panels of an axis-break row. LAZY: loaded by `Stage/useBreakRowStates`
// the first time a break is drawn over a sheet that has row styles and a series that asks for them.
//
// A break panel is cut from the sheet's analysis view, so the point `j` of a panel is the sheet's row
// `panelSheetRows(panel)[j]` (the mapping the Select rows box and the per-point texts already use). Its colour and
// glyph are that row's cells, resolved through `rowStateSpecs` exactly as the flat plot's. The export draws the same
// rows the same way: its series carries the per-row arrays of the request's rows (`lib/rowStyleExport`) and the
// renderer cuts them by each panel's x range (`calc/figure_break_rows.py`); `tests/fixtures/wire/
// row_states_break.json` pins the two together. A panel whose points cannot be named exactly gets none (never a
// colour on the wrong measurement).

import type { ColorScatterSpec } from "./colorscatter";
import type { BreakPanel } from "./facet";
import type { Composition } from "./composition";
import { greyBreakPanels, panelMarkSpecs } from "./breakMarks";
import { panelSheetRows } from "./panelSheetRows";
import { usableRowStyle } from "./rowStyle";
import { rowStateSpecs } from "./rowStyleSpecs";
import type { Dataset, SeriesStyle } from "./types";

/** `specs` without their size key: the key is drawn once, on the last panel, where the export puts it (`calc/figure_break_marks.finish_marks`). */
function withoutSizeKey(specs: Map<number, ColorScatterSpec>): Map<number, ColorScatterSpec> {
  return new Map([...specs].map(([col, spec]) => [col, spec.size ? { ...spec, size: undefined } : spec]));
}

/** `c` with each panel's marks attached, or `c` itself when no panel gets any: the excluded rows drawn grey when `grey`
 *  (`lib/breakMarks`), then each series' colour-by / size-by, then its row states on top (a row with a state takes its
 *  colour and glyph, every other keeps the scale's). `view` is the sheet the panels were cut from (the plot's window of
 *  `sheet`), `offset` its first row in `sheet`. */
export function withBreakRowStates(
  c: Composition,
  sheet: Dataset,
  view: Dataset,
  xKey: number | null,
  offset: number,
  styles: Record<number, SeriesStyle>,
  grey = false,
): Composition {
  if (c.kind !== "break") return c;
  const rs = usableRowStyle(sheet);
  const cut = grey && c.source ? greyBreakPanels(c.panels, view, c.source) : c.panels;
  let changed = cut !== c.panels;
  const panels = cut.map((p, i): BreakPanel => {
    const base = panelMarkSpecs(p, view, styles);
    const rows = rs ? panelSheetRows({ full: undefined, ...p }, view, xKey, offset) : null;
    const colorBy = rs && rows ? rowStateSpecs(base, { ...rs, size: undefined }, rows, p.channels, styles) /* a panel draws no row sizes (its export does not) */ : base;
    if (colorBy.size === 0) return p;
    changed = true;
    return { ...p, colorBy: i === cut.length - 1 ? colorBy : withoutSizeKey(colorBy) };
  });
  return changed ? { ...c, panels } : c;
}
