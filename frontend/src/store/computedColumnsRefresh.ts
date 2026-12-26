// The half of `./computedColumns` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./computedColumns` re-exports it, so importers name that module.

import { FIT_CALL_RE } from "../lib/fitCallPattern";
import { type SliceGet } from "./computedColumns";

/** P2.5 fitted-value use: after `id`'s saved fit changed, OR an add/edit may
 *  have introduced a fit()/fitval() reference with no snapshot yet (finding
 *  4), re-resolve its columns' fitted values (store/derivedColumnRun, lazy —
 *  so it lands a tick later). Finding 8: skip the import entirely when
 *  nothing on `id` could need it, and report an import failure through the
 *  app's own status line instead of an unhandled rejection. */
export function refreshFitRefsLater(id: string, get: SliceGet): void {
  const formulas = get().datasets.find((d) => d.id === id)?.formulas;
  if (!formulas?.some((f) => f.derived?.fits?.length || FIT_CALL_RE.test(f.expr))) return;
  void import("./fitRefsRun")
    .then((m) => m.refreshFitRefsFor(id))
    .catch((e) => get().setStatus(`could not refresh fitted-value columns: ${e instanceof Error ? e.message : "error"}`, "danger"));
}
