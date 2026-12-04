// Data-driven marks on the panels of an axis-break row (LAZY, with `lib/breakRowStates`): a series' colour-by and
// size-by, and the excluded rows drawn grey, as the flat plot draws them.
//
// A break panel is cut from the sheet's analysis view, so panel point j is row `panel.rows[j]` of it. The colour
// scale and the size key are the WHOLE analysis view's (`buildColorByColumns` / `withSizes` over it, so every panel
// of a row shares one scale and one key, as the export's single colourbar and size legend do); each panel then takes
// its own rows of the z column and the per-row diameters. The export draws the same (`calc/figure_break_marks.py`),
// pinned by `tests/fixtures/wire/break_marks.json`.

import { buildColorByColumns, type ColorScatterSpec } from "./colorscatter";
import { breakPayloads, type BreakPanel } from "./facet";
import { withSizes } from "./marksImpl";
import { buildColumns, maskExcludedPayload } from "./plotdata";
import { analysisData, droppedRows, hiddenOnPlot } from "./rowstate";
import { sizeDiameter } from "./sizescatter";
import type { Dataset, SeriesStyle } from "./types";

const finite = (v: number | null | undefined): number | null => (v != null && Number.isFinite(v) ? v : null);

/** `panel`'s colour-by and size-by specs (uPlot column -> spec), its rows cut from the whole view's scale. */
export function panelMarkSpecs(panel: BreakPanel, view: Dataset, styles: Record<number, SeriesStyle>): Map<number, ColorScatterSpec> {
  const out = new Map<number, ColorScatterSpec>();
  const n = (panel.payload.data[0] as ArrayLike<unknown>).length;
  if (!panel.rows || panel.rows.length !== n || !panel.channels.some((ch) => styles[ch]?.colorBy != null || styles[ch]?.sizeBy != null)) return out;
  const adata = analysisData(view) ?? view.data;
  const whole = withSizes(buildColorByColumns(adata, panel.channels, styles), adata, panel.channels, styles);
  const src = panel.full ? view.data : adata;
  for (const [col, spec] of whole) {
    const key = spec.size;
    out.set(col, {
      ...spec,
      z: spec.flat ? [] : panel.rows.map((r) => finite(src.values[r]?.[spec.channel])),
      ...(key ? { diam: panel.rows.map((r) => sizeDiameter(key, src.values[r]?.[key.channel])) } : {}),
    });
  }
  return out;
}

/** The panels with each excluded / filtered-out row drawn as a muted "(excluded)" companion, as the flat plot does
 *  (`plotdata.maskExcludedPayload`). The panels are the FULL cut of the sheet (`breakPayloads` over every row), which
 *  is the export's own partition: its grey build appends the excluded rows as ghost channels and the break renderer
 *  panels every row's x (`calc/figure_break.py::_visible_bounds`). So a segment whose every row is excluded is a panel
 *  here too, holding only its companion points. Every panel takes the analysis panels' channel list, as the export's
 *  one `y_keys` does. Nothing dropped at a finite x: the plain panels. */
export function greyBreakPanels(
  panels: BreakPanel[],
  view: Dataset,
  source: { breaks: readonly [number, number][]; xKey: number | null },
): BreakPanel[] {
  const dropped = droppedRows(view);
  if (dropped.size === 0 || panels.length === 0) return panels;
  const channels = panels[0].channels;
  const cut = breakPayloads(view.data, source.xKey, channels, source.breaks);
  const hidden = hiddenOnPlot(view); // the Data filter's "hide filtered rows on the plot": drawn nowhere, not even grey
  const gone = cut.map((f) => new Set((f.rows ?? []).flatMap((r, j) => (hidden.has(r) ? [j] : []))));
  const locals = cut.map((f) => {
    const local = new Set<number>();
    (f.rows ?? []).forEach((r, j) => dropped.has(r) && local.add(j));
    return local;
  });
  if (!locals.some((l) => l.size > 0)) return panels;
  return cut.map((f, i): BreakPanel => {
    const payload = buildColumns(f.data ?? view.data, null, source.xKey, channels);
    return { ...f, channels, payload: maskExcludedPayload(payload, locals[i], "grey", gone[i]), full: true };
  });
}
