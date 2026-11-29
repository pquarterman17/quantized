// A finished Select rows box on one panel, applied: the sheet rows it names (lib/panelBoxRows.ts) become the row
// selection through the row-state model, as the single plot's box does, or the reason it cannot is toasted. Loaded on
// demand from Stage/usePanelBoxSelect.ts.

import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";
import { spatialPlottedChannels, type SpatialPanel } from "./multipanel";
import { panelBoxRows, type PanelBoxPick } from "./panelBoxRows";
import type { PanelWindowInfo } from "./panelRowRanges";
import type { PlotPayload } from "./plotdata";
import type { RowRange } from "./rowRange";
import { windowedDataset } from "./rowWindowDataset";
import { spatialBoxRows } from "./spatialBoxRows";
import { stackBoxPick } from "./stackBoxRows";
import type { Dataset } from "./types";

export function applyPanelBox(
  panel: Parameters<typeof panelBoxRows>[0],
  args: { view: Parameters<typeof panelBoxRows>[1]; xKey: number | null; offset: number; hidden: readonly number[]; label: string },
  pick: PanelBoxPick,
): void {
  const rows = panelBoxRows(panel, args.view, args.xKey, args.offset, pick, args.hidden);
  if (typeof rows === "string") return void toast(`couldn't select those points: ${rows}`, "danger");
  const st = useApp.getState();
  st.setRowSelection(rows);
  st.setStatus(`selected ${rows.length} row${rows.length === 1 ? "" : "s"} in panel ${args.label}`);
}

/** The same for a panel of a per-channel stack: its rows come from the panel's own payload, verified against the sheet. */
export function applyStackBox(
  panel: PlotPayload,
  args: { sheet: Dataset; range: RowRange | undefined; xKey: number | null; label: string },
  pick: PanelBoxPick,
): void {
  const got = stackBoxPick(panel, args.sheet, args.range, args.xKey, pick);
  if (typeof got === "string") return void toast(`couldn't select those points: ${got}`, "danger");
  const { rows, drawn, total } = got;
  const st = useApp.getState();
  st.setRowSelection(rows);
  // A decimated panel draws a subset of its rows, and only drawn points can be selected.
  const note = drawn < total ? ` (the panel draws ${drawn} of its ${total} rows; only drawn points are selected)` : "";
  st.setStatus(`selected ${rows.length} row${rows.length === 1 ? "" : "s"} in panel ${args.label}${note}`);
}

/** What a spatial page hands the box: its panels, the live sheets they are drawn from, and each panel's effective window. */
export interface SpatialBoxSource {
  panels: readonly SpatialPanel[];
  datasets: readonly Dataset[];
  windows: readonly PanelWindowInfo[];
}

/** The same for panel `index` of a page of panels drawn from their own sheets: its rows are rows of ITS sheet (the panel's own
 *  window applied, `spatialBoxRows`), and the selection carries that sheet (`selection.datasetId`). The worksheet, Keep only and
 *  Exclude follow it once that sheet is the active one; the status line says which sheet the rows are on. */
export function applySpatialBox(panel: PlotPayload, src: SpatialBoxSource, index: number, pick: PanelBoxPick): void {
  const p = src.panels[index];
  const w = src.windows[index];
  const live = src.datasets.find((d) => d.id === p?.datasetId);
  const refuse = (why: string) => void toast(`couldn't select those points: ${why}`, "danger");
  if (!p || !w || !live) return refuse("that panel is not on the page any more");
  if (live.pending != null) return refuse("that panel's worksheet is still loading");
  if (w.range?.refused !== undefined) return refuse(w.range.refused); // a window that cannot be read draws no rows, and is never widened
  const offset = w.range && !w.refusal ? w.range.from : 0; // a window that does not fit is not applied: the panel draws every row
  const rows = spatialBoxRows(panel, windowedDataset(live, w.range), offset, spatialPlottedChannels(p), p.xKey, pick);
  if (typeof rows === "string") return refuse(rows);
  const st = useApp.getState();
  useApp.setState({ selection: rows.length ? { datasetId: live.id, rows } : null });
  const where = live.id === st.activeId ? "" : ` of “${live.name}” (make it the active sheet to Keep or Exclude them)`;
  st.setStatus(`selected ${rows.length} row${rows.length === 1 ? "" : "s"}${where} in panel ${index + 1}`);
}
