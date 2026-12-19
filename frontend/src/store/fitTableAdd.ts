// Adding a fit's results table to the focused graph: the one write behind the "Add results table to graph" button
// and the drag of the table onto a plot (components/Stage/fitTableDrop). One undo step; the layer is a SNAPSHOT of
// the fit, so a later fit needs "Update table" (components/workshops/curvefit/FitTableControls), which finds the
// layer through `lastFitTable`. Lazy: imported by the Curve Fit results and the graph drop, never at startup.

import { fitTableAt } from "../lib/fitLabelPlace";
import { fitToCaps, fitTableLayer } from "../lib/fitTableLayer";
import { tableSizeFor } from "../lib/fitTableSize";
import { fitLabelBoxes, fitLabelCorners } from "./fitAnnotationActions";
import { rememberTableOwner, type TableOwner } from "../lib/tableOwners";
import { ownCurveFitOverlay } from "./curveFitOverlay";
import { rememberFitTable } from "./fitTableLinks";
import { addLayer, nextLayerId } from "./graphLayerEdit";
import { useApp } from "./useApp";

/** The table last added per fit source: which graph window and layer, and the exact rows written. "Update table" acts
 *  only on that window's layer and refuses when the rows no longer equal what was written (the user edited it). */
export const lastFitTable = new Map<string, { windowId: string; layerId: string; rows: string }>();

export interface FitTableAdd {
  sourceKey: string;
  rows: string[][];
  /** " (cut to ...)" when the table was cut to the caps. */
  note: string;
  /** The fitted points: with no `drop`, the table goes over their emptiest corner. */
  data?: { x: readonly number[]; y: readonly number[] };
  /** Where a drag left it: the table's top-left corner as shares of the plot frame (kept inside it). */
  drop?: { x: number; y: number };
  /** The plot frame's size in px (the button and the drop both measure it): the table is sized to its text in it. */
  area?: { w: number; h: number } | null;
  /** The curve the table was made for (a single fit's dataset and channel); absent = read from the Curve Fit curve showing. */
  owner?: TableOwner | null;
}

/** Which curve the results table of `sourceKey` was made for: the Curve Fit's curve showing now, for a single fit (`single:<dataset>`).
 *  Recorded for the session only (lib/tableOwners); a global or batch table spans several curves and has no one. */
export function noteTableOwner(sourceKey: string, layerId: string, owner?: TableOwner | null): void {
  if (owner) return rememberTableOwner(layerId, owner); // the fit itself says which channel it fitted
  const datasetId = sourceKey.startsWith("single:") ? sourceKey.slice("single:".length) : "";
  const curve = datasetId ? ownCurveFitOverlay(datasetId) : null;
  rememberTableOwner(layerId, curve ? { datasetId, yKey: curve.binding.yKey } : null);
}

export function addFitTableLayer({ sourceKey, rows, note, data, drop, area, owner }: FitTableAdd): boolean {
  const id = nextLayerId();
  const [w, h] = tableSizeFor(rows, area);
  const at = drop
    ? [Math.min(Math.max(0, drop.x), 1 - w), Math.min(Math.max(0, drop.y), 1 - h), w, h] as [number, number, number, number]
    : data ? fitTableAt(data.x, data.y, [w, h], fitLabelCorners(), fitLabelBoxes()) : null;
  if (!addLayer(fitTableLayer(id, rows, at))) return false;
  const windowId = useApp.getState().focusedWindowId ?? "";
  lastFitTable.set(sourceKey, { windowId, layerId: id, rows: JSON.stringify(fitToCaps(rows).rows) });
  noteTableOwner(sourceKey, id, owner); // the panel that holds this curve owns the table in a stacked or paneled view (lib/layerPanels)
  rememberFitTable(sourceKey, windowId, id); // the fit label then prints the equation and R² only
  useApp.getState().setStatus(`added a results table to the graph${note} (Undo removes). It is a snapshot: a new fit needs Update table.`);
  return true;
}
