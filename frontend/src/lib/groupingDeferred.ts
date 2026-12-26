// The half of `./grouping` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./grouping` re-exports it, so importers name that module.

import type { Dataset } from "./types";

/** Origin's own name of this worksheet; "" where the file did not give one. */
export function originSheetName(d: Dataset): string {
  const raw = (d.data.metadata as Record<string, unknown> | undefined)?.["origin_sheet_name"];
  return typeof raw === "string" ? raw : "";
}
