// Per-panel row windows on a page of panels drawn from other sheets (ROW_RANGE_CONTRACT 3.6, decisions P1-P7).
//
// A spatial panel is re-derived from its source each time (`originSpatialPanels.resolveFigurePanels`), so a window does
// not live on the panel: it lives on the plot view, `PlotView.panelRowRanges`, keyed by the panel's stable identity
// (`panelRangeKey`). The window is POSITIONS on that panel's own sheet, like every row range (lib/rowRange), so the key
// carries the sheet: a panel rebound to another sheet no longer resolves its old key (rows 21-44 of one sheet are other
// rows of another), and a row operation on a sheet can find the windows it must shift without the page being open.
//
// ONE function, `windowSpatialSheets`, cuts the panels' sheets for the screen (`Stage/MultiPanelStage`) and for "Export
// page" (`lib/exportPageCommand`), and ONE predicate, `spatialWindowRefusals`, says what the export must refuse and what
// the screen must report as "not applied". They cannot disagree about which rows a panel holds
// (tests/fixtures/wire/row_range_panel_page.json pins the export against the screen).
//
// Pure: no store, no React.

import { spatialComposition } from "./compositionSpatial";
import type { Composition } from "./composition";
import type { SpatialPanel } from "./multipanel";
import { rowRangeLabel, rowRangeRefusal, type RowRange } from "./rowRange";
import { windowedDataset } from "./rowWindowDataset";
import type { Dataset } from "./types";

/** `PlotView.panelRowRanges`: a panel's own window, by `panelRangeKey`. */
export type PanelRowRanges = Record<string, RowRange>;

/** The slice of the plot view that decides a spatial panel's rows. */
export interface PanelWindowView {
  /** The plot's own window (P1): it narrows only the panels drawn from `activeId`'s sheet. */
  rowRange: RowRange | null | undefined;
  panelRowRanges: PanelRowRanges | null | undefined;
  activeId: string | null;
}

const FIG = "fig:";
const IDX = "idx:";

/** The panel's stable identity (P3): its first `sourceFigureIds` entry, else its position on the page, then the sheet it is
 *  drawn from. A key that does not match a panel of the page is dropped (`staleKeys`), never attached by position. */
export function panelRangeKey(panel: SpatialPanel, index: number): string {
  const first = panel.sourceFigureIds?.[0];
  return `${first !== undefined ? FIG + first : IDX + index}@${panel.datasetId}`;
}

/** Does `key` belong to a panel of the worksheet `datasetId`? (The shift of a row operation on that sheet.) */
export const keyIsOnSheet = (key: string, datasetId: string): boolean => key.endsWith(`@${datasetId}`);

/** The keys of `ranges` that name no panel of `panels` any more. */
export function staleKeys(ranges: PanelRowRanges | null | undefined, panels: readonly SpatialPanel[]): string[] {
  const live = new Set(panels.map(panelRangeKey));
  return Object.keys(ranges ?? {}).filter((key) => !live.has(key));
}

/** A stored entry as a window: its positions, plus a NAMED LINK (`named` the range's id, `namedAs` its name, `refused` why it
 *  cannot be read now) when it follows a named range (`store/panelRangeLinkSync` keeps its positions current). A "was" it
 *  might carry is never read, and a value that is not a window at all becomes one the resolver refuses ("The row range is
 *  not valid."). */
export function plainRange(value: unknown): RowRange {
  const { from, to, named, namedAs, refused } = (value && typeof value === "object" ? value : {}) as Partial<RowRange>;
  const link = typeof named === "string" && named ? { named, ...(typeof namedAs === "string" ? { namedAs } : {}), ...(typeof refused === "string" ? { refused } : {}) } : {};
  return { from: from as number, to: to as number, ...link };
}

/** A panel's own window, or undefined. `ranges` may come from a hand-edited file: anything not an object is ignored. */
export function ownWindow(ranges: PanelRowRanges | null | undefined, key: string): RowRange | undefined {
  return ranges && typeof ranges === "object" && Object.prototype.hasOwnProperty.call(ranges, key) ? plainRange(ranges[key]) : undefined;
}

/** The text a window shows next to its panel ("rows 21-44 of 200", or why it is not applied). */
export function panelWindowText(range: RowRange, ds: Dataset | undefined): { text: string; refusal: string | null } {
  const tag = range.namedAs ? `${range.namedAs}: ` : ""; // a window that follows a named range says whose
  if (range.refused !== undefined) return { text: `${tag}no rows`, refusal: `${range.refused}. The panel draws no rows until the named range can be read, or this link is replaced` };
  if (!ds || ds.pending != null) return { text: `${tag}${rowRangeLabel(range)}`, refusal: null };
  const rows = ds.data.time.length;
  const refusal = rowRangeRefusal(range, rows);
  return refusal ? { text: `${tag}${rowRangeLabel(range)} not applied`, refusal } : { text: `${tag}${rowRangeLabel(range)} of ${rows.toLocaleString()}`, refusal: null };
}

export interface PanelWindowInfo {
  index: number;
  key: string;
  /** What the panel draws: its own window, else the plot's when it is on the plot's sheet, else none. */
  range: RowRange | undefined;
  /** True when `range` is the panel's own (P2), false when it is the plot's (P1). */
  own: boolean;
  /** Why the window cannot be applied to the panel's sheet (null = it can, or the sheet is still loading). */
  refusal: string | null;
}

/** Each panel's effective window and whether it fits (the one place that decides it). */
export function panelWindows(panels: readonly SpatialPanel[], sheets: readonly Dataset[], view: PanelWindowView): PanelWindowInfo[] {
  return panels.map((panel, index) => {
    const key = panelRangeKey(panel, index);
    const mine = ownWindow(view.panelRowRanges, key);
    const range = mine ?? (view.rowRange && panel.datasetId === view.activeId ? view.rowRange : undefined);
    const ds = sheets.find((d) => d.id === panel.datasetId);
    const refusal = range && ds && ds.pending == null ? rowRangeRefusal(range, ds.data.time.length) : null;
    return { index, key, range, own: mine !== undefined, refusal };
  });
}

/** What "Export page" must refuse, with the wording of each: the plot's window on a panel of its sheet ("plot row range")
 *  and a panel's own window ("panel N row range"). The grid draws a refused window as "not applied" (every row), so the same
 *  list is what its chip reports. */
export function spatialWindowRefusals(panels: readonly SpatialPanel[], sheets: readonly Dataset[], view: PanelWindowView): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of panelWindows(panels, sheets, view)) {
    if (!w.refusal) continue;
    const text = w.own ? `panel ${w.index + 1} row range: ${w.refusal}` : `plot row range: ${w.refusal}`;
    if (!seen.has(text)) out.push(text);
    seen.add(text);
  }
  return out;
}

const windowedId = (datasetId: string, key: string): string => `${datasetId}#win:${key}`;

export interface WindowedSpatial {
  composition: Composition | null;
  /** The sheets to draw from: the plot's window applied to the plot's own sheet (P1), plus one cut sheet per panel that has a
   *  window of its own, under the id its re-pointed panel carries. */
  sheets: Dataset[];
  windows: PanelWindowInfo[];
}

/** The panels of a page and the sheets they draw, cut to their windows. A panel with a window of its own is re-pointed at a
 *  cut copy of its sheet (the rows re-based, its exclusions with them, as every windowed sheet is); the rest draw the plot's
 *  sheet cut to the plot's window, exactly as before. A window that does not fit is not applied (the sheet is drawn whole).
 *  Nothing is windowed: the inputs come back untouched, so a page with no window renders as it always did. */
export function windowSpatialSheets(composition: Composition | null, panels: readonly SpatialPanel[], datasets: readonly Dataset[], view: PanelWindowView): WindowedSpatial {
  const windows = panelWindows(panels, datasets, view);
  const base = view.rowRange ? datasets.map((d) => (d.id === view.activeId ? windowedDataset(d, view.rowRange) : d)) : (datasets as Dataset[]);
  const owned = windows.filter((w) => w.own && w.range);
  if (owned.length === 0) return { composition, sheets: base, windows };
  const extra: Dataset[] = [];
  const cut = panels.map((panel, i) => {
    const w = windows[i];
    const ds = datasets.find((d) => d.id === panel.datasetId);
    if (!w.own || !w.range || !ds) return panel;
    const id = windowedId(panel.datasetId, w.key);
    extra.push({ ...windowedDataset(ds, w.range), id });
    return { ...panel, datasetId: id };
  });
  return { composition: spatialComposition(cut), sheets: [...base, ...extra], windows };
}
