// The status-line note when a results table must still cover part of the legend (lib/tableLegendRule COVERS_MESSAGE; the export's counterpart is its warning).

import { COVERS_MESSAGE } from "../lib/tableLegendRule";
import { useApp } from "./useApp";

export function sayTableCoversLegend(): void {
  useApp.getState().setStatus(COVERS_MESSAGE, "warn");
}
