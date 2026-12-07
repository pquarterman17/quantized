// A row edit marks the edited sheet's saved fit "out of date" (touchDataset: the recalculation engine cannot tell an edit
// outside the rows the fit read from one inside them). This settles that mark right after the edit, in a lazy chunk: the
// mark is taken off again, and the fit result's own source claim restamped, ONLY when a refit is proven to give the same
// parameters. A false "up to date" would be a wrong value, so every doubt keeps the mark.
//
// The proof, all of it required:
//   1. The fit recorded its rows (`rowIds`) and its channels, and the sheet is loaded in full. An older fit that recorded
//      no rows read "the whole view": any edit can change it, so it keeps today's behaviour.
//   2. A saved result of the fit holds the fingerprint of the raw data the fit ran on (`sourceFingerprint`, stamped at fit
//      time and again at every refit).
//   3. A sheet from the undo history has that exact raw data and the same fit (same recipe; only the recorded row
//      POSITIONS may differ, an insert or delete above moved them), and the fit was not marked there. It is a state in
//      which the fit was known fresh, so the numbers the fit read there are the numbers it was fitted on. This also holds for the first edit after a
//      `.dwk` reload, because every edit records the sheet it starts from.
//   4. What the fit reads now (`fitDataForSpec`, the very function a recalculation refits from: X, Y and the weights, after
//      exclusions, filters and the recorded row positions) is element for element what it read on that sheet.
// An edit that changed a value the fit read, deleted/excluded/re-included/filtered a row it read, or moved its rows by a
// sort fails 4 (or the replay refuses outright) and stays marked. Pure decision in `fitReadsUnchanged`.

import { isFitResultForDataset } from "../lib/fitAnalysisResultLive";
import { downstreamOf } from "../lib/recalc";
import { fitDataForSpec } from "../lib/fitselection";
import { rawSourceFingerprint, sameFingerprint } from "../lib/textFingerprint";
import type { Dataset, FitSpec } from "../lib/types";
import { useApp } from "./useApp";

/** How far back in the undo history a sheet with the fit-time data is looked for. */
const LOOK_BACK = 8;

/** The fit's recipe without the recorded row positions, which an insert or delete legitimately rewrites. */
function recipeKey(spec: FitSpec): string {
  const { rowIds: _r, sourceRowCount: _s, fitRange: _f, ...rest } = spec;
  return JSON.stringify(rest);
}

const sameNumbers = (a: readonly number[] | null | undefined, b: readonly number[] | null | undefined): boolean =>
  a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]) || v === b[i]));

/** What a recalculation of `d`'s saved fit would read, or null when it cannot (the replay refuses, or the fit is not
 *  eligible for this rule). */
function readOf(d: Dataset | undefined): { x: number[]; y: number[]; dy: number[] | null } | null {
  const spec = d?.fitSpec;
  if (!d || d.pending || !spec || spec.rowIds === undefined) return null;
  if (spec.xKey === undefined && spec.yKey === undefined) return null; // a legacy recipe reads the live plot selection
  const sel = fitDataForSpec(d, spec, null, null, null);
  return sel ? { x: sel.x, y: sel.y, dy: sel.dy ?? null } : null;
}

/** Do `before` (a sheet the fit was fresh on) and `now` give the same refit? Both must be replayable. */
export function fitReadsUnchanged(before: Dataset, now: Dataset): boolean {
  if (!before.fitSpec || !now.fitSpec || recipeKey(before.fitSpec) !== recipeKey(now.fitSpec)) return false;
  const a = readOf(before);
  const b = readOf(now);
  return !!a && !!b && sameNumbers(a.x, b.x) && sameNumbers(a.y, b.y) && sameNumbers(a.dy, b.dy);
}

/** After a touch marked sheet `id`'s fit: take the mark off when the proof above holds. Never adds a mark. */
export function settleFitMarks(id: string): void {
  const s = useApp.getState();
  if (!s.staleFits.includes(id)) return;
  const now = s.datasets.find((d) => d.id === id);
  const results = s.analysisResults.filter((r) => isFitResultForDataset(r, id));
  if (!now?.fitSpec || results.length === 0) return;
  // A sheet that reads another (a background, a derived worksheet) is re-derived from it AFTER the edit that marked it, so
  // what its own rows hold now says nothing yet: it keeps the mark until that recalculation refits it.
  if (s.datasets.some((o) => o.id !== id && downstreamOf(s.datasets, o.id).fits.includes(id))) return;
  const claimed = results.map((r) => r.sourceFingerprint);
  if (claimed.some((f) => f === undefined)) return;
  const proven = [...s.history].reverse().slice(0, LOOK_BACK).some((entry) => {
    const before = entry.snapshot.datasets.find((d) => d.id === id);
    if (!before || before.pending || !before.fitSpec) return false;
    if (entry.snapshot.staleFits?.includes(id)) return false; // already out of date there, for whatever reason: it proves nothing
    const raw = rawSourceFingerprint(before.data);
    return claimed.every((f) => sameFingerprint(f, raw)) && fitReadsUnchanged(before, now);
  });
  if (!proven) return;
  const stamp = rawSourceFingerprint(now.data);
  useApp.setState((state) => ({
    staleFits: state.staleFits.filter((f) => f !== id),
    analysisResults: state.analysisResults.map((r) => (isFitResultForDataset(r, id) ? { ...r, sourceFingerprint: stamp } : r)),
  }));
}

// Installed by loading this module, which the lazy cell-edit chunk does (store/recordedRefRestamp.ts): nothing eager pays for
// it, and every edit that reaches a worksheet's rows or exclusions finds it in place. The settle runs inside the very `set`
// that marked the fit, so the Library never paints the mark. An edit made before the worksheet was ever opened (a command
// alone) keeps the mark, which is the safe side.
useApp.subscribe((state, prev) => {
  if (state.staleFits === prev.staleFits) return;
  for (const id of state.staleFits) if (!prev.staleFits.includes(id)) settleFitMarks(id);
});
