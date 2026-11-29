// A finished Select rows box on one panel, applied: the sheet rows it names (lib/panelBoxRows.ts) become the row
// selection through the row-state model, as the single plot's box does, or the reason it cannot is toasted. Loaded on
// demand from Stage/usePanelBoxSelect.ts.

import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";
import { panelBoxRows, type PanelBoxPick } from "./panelBoxRows";
import type { PlotPayload } from "./plotdata";
import type { RowRange } from "./rowRange";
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
