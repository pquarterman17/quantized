// The half of `./derivedWorksheets` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./derivedWorksheets` re-exports it, so importers name that module.

import type { ColumnShift } from "../lib/channelRemap";
import type { Dataset } from "../lib/types";
import { type SliceGet } from "./derivedWorksheets";

/** Re-run a derived worksheet's pipeline (its own `.corrections`) against its
 *  SOURCE's current displayed table — the K5c/K5d "real executor happy
 *  path". Called only from `recalcNow`; never synchronously from
 *  `touchDataset`.
 *
 *  Review round P1-1: the base is `source.data`, NEVER `source.raw`.
 *  `.raw` means "MY OWN pristine pre-correction cache" — correct inside
 *  store/corrections.ts for in-place re-correction, WRONG for a cross-
 *  dataset source reference. L0.50's "source" is the source's CURRENT
 *  displayed table: reading `.raw` here silently discards the source's own
 *  correction pipeline, and for a chain (C derived from B, B itself
 *  derived from A) skips straight past B's entire pipeline to A's raw
 *  value — chains stop composing. A still-pending (lazy, preview-only)
 *  source fails closed rather than deriving from a downsampled preview;
 *  the caller (recalcNow) surfaces this and leaves the sheet stale.
 *
 *  SILENT_STATE_CORRUPTION_PLAN #4 (Class B): `corrected` below is the
 *  SOURCE's own table run through THIS sheet's pipeline — it has never had
 *  THIS sheet's `.formulas` appended, so it must go through the
 *  non-stripping `recomputeFromBase` (lib/formulaInputs.ts), never
 *  `recompute`/`recomputeWithErrors` (useApp.ts/formula.ts). Those STRIP
 *  the last `sheet.formulas.length` columns before reapplying — correct for
 *  a dataset's own `.data` (which already carries its own stale computed
 *  columns) but wrong here, where those trailing columns are REAL source
 *  columns (e.g. the source's own computed column) that were never the
 *  sheet's formulas at all. See derivedWorksheets.test.ts's #4 probe.
 *
 *  Also reports `shift`, the one base column the sheet lost or gained: a
 *  column the source drops (a removed computed column) drops out of the sheet
 *  too and every later column shifts down; one it gains shifts them up. The sheet's own formulas and
 *  channel-indexed fields follow here (store/derivedSheetShift.ts); the caller
 *  remaps the references held outside it (store/columnRemovalRefs.ts). */
export async function recomputeDerivedSheet(
  get: SliceGet,
  sheet: Dataset,
): Promise<{ sheet: Dataset; shift: ColumnShift | null }> {
  const { runDerivedWorksheetRecompute } = await import("./derivedWorksheetsRecompute");
  return runDerivedWorksheetRecompute(get, sheet);
}
