// The half of `./api` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./api` re-exports it, so importers name that module.

import { postDownload } from "./api/http";
import type { DataStruct } from "./types";

// ── Export (file downloads) ─────────────────────────────────────────────────
/** Export XRD data as CSV / Origin ASCII; triggers a browser download.
 *  `signal` lets a caller abort mid-request (P3.4 safe-cancel-for-export —
 *  see lib/exportActive.ts) the same way importFile's does; the backend may
 *  still finish rendering server-side, the client just stops waiting and the
 *  download never fires (postDownload's own abort-race guard). */
export function exportXrdCsv(body: {
  dataset: DataStruct;
  fmt?: string;
  intensity?: string;
  include_metadata?: boolean;
  filename?: string;
}, signal?: AbortSignal): Promise<void> {
  return postDownload("/api/export/xrd-csv", body, "export.csv", signal);
}

/** Export a DataStruct (+ optional corrected view) as a self-describing HDF5
 *  file; triggers a browser download. `signal` — see exportXrdCsv. */
export function exportHdf5(body: {
  dataset: DataStruct;
  corrected?: DataStruct | null;
  filename?: string;
}, signal?: AbortSignal): Promise<void> {
  return postDownload("/api/export/hdf5", body, "export.h5", signal);
}

/** Export several datasets side-by-side into one role-based CSV. */
export function exportConsolidated(body: {
  datasets: { dataset: DataStruct; name: string }[];
  fmt?: string;
  filename?: string;
}, signal?: AbortSignal): Promise<void> {
  return postDownload("/api/export/consolidated", body, "consolidated.csv", signal);
}
