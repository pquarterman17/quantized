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
import { analysisData, droppedRows } from "./rowstate";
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
 *  (`plotdata.maskExcludedPayload`): each panel is re-cut from the FULL rows over its own channels. The export's grey
 *  build appends the same rows as ghost channels. A row whose panels no longer line up with the full cut (a segment
 *  whose every row is excluded) keeps the plain panels: never a point on the wrong panel. */
export function greyBreakPanels(
  panels: BreakPanel[],
  view: Dataset,
  source: { breaks: readonly [number, number][]; xKey: number | null },
): BreakPanel[] {
  const dropped = droppedRows(view);
  if (dropped.size === 0) return panels;
  const full = breakPayloads(view.data, source.xKey, panels[0]?.channels ?? null, source.breaks);
  if (full.length !== panels.length) return panels;
  let changed = false;
  const out = panels.map((p, i): BreakPanel => {
    const f = full[i];
    const rows = f.rows ?? [];
    const local = new Set<number>();
    rows.forEach((r, j) => dropped.has(r) && local.add(j));
    if (local.size === 0 || rows.length - local.size !== (p.rows?.length ?? -1)) return p;
    changed = true;
    const payload = buildColumns(f.data ?? view.data, null, source.xKey, p.channels);
    return { ...p, payload: maskExcludedPayload(payload, local, "grey"), data: f.data, rows, xRange: f.xRange, full: true };
  });
  return changed ? out : panels;
}
