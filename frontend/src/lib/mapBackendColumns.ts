// The X / Y / value columns the map-analysis routes use when a request names none (calc/_map_points._defaults):
// the value is "Intensity" (else the last column) and the other two columns are the axes, in order; with more than
// two others, "2Theta" plus the map's `axis1_name`. Map analysis records them so a result run without picks can
// still say which map it ran on and reopen on it. Pinned against the backend by tests/fixtures/wire/map_default_columns.json.

import type { MapColumns } from "./mapAnalysisReopenSeed";
import type { DataStruct } from "./types";

export function backendMapColumns(data: DataStruct): MapColumns | null {
  const labels = data.labels;
  if (labels.length < 3) return null;
  const z = labels.includes("Intensity") ? labels.indexOf("Intensity") : labels.length - 1;
  const others = labels.map((_, i) => i).filter((i) => i !== z);
  if (others.length === 2) return [others[0]!, others[1]!, z];
  const secondary = data.metadata?.["axis1_name"];
  if (labels.includes("2Theta") && typeof secondary === "string" && labels.includes(secondary)) {
    return [labels.indexOf("2Theta"), labels.indexOf(secondary), z];
  }
  return null;
}
