// Fit recomputation for the recalc graph (MAIN_PLAN #1 / #30).
//
// Split out of useApp.ts's `recalcNow` under the store-size ratchet, and the
// split is cohesive rather than merely convenient: this is the ONE place a
// saved fit recipe is replayed, so #30's "was this result recomputed or is it
// the original?" stamping belongs beside it.
//
// The recipe is authoritative: `fitDataForSpec` reproduces the CHANNELS the fit
// recorded, falling back to the live plotted selection only for legacy specs
// that predate the recipe — never to time/values[0], which is the bug the audit
// found in the first place.

import { fitModel } from "../lib/api";
import { dropGapRows } from "../lib/api/finitePairs";
import { boundsFromWire } from "../lib/fitBoundsWire";
import { refreshFitRefsLater } from "./computedColumns";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** Re-run every stale fit, clearing each from `staleFits` as it settles. */
export async function recomputeStaleFits(set: SliceSet, get: SliceGet, automatic = false): Promise<void> {
  for (const id of [...get().staleFits]) {
    const d = get().datasets.find((x) => x.id === id);
    // Each fit's own mode (lib/fitRecalcMode.ts): Never is dropped from the stale list and left alone; an automatic pass refits only the
    // fits that are Automatic; a requested pass ("Recalculate now") also refits the ones set to When asked.
    const mode = d?.fitSpec?.recalc ?? (automatic ? get().recalcMode : "manual");
    if (d?.fitSpec?.recalc === "off") { set((s) => ({ staleFits: s.staleFits.filter((x) => x !== id) })); continue; }
    if (automatic && mode !== "auto") continue;
    if (automatic && get().recalcMode !== "auto" && get().staleDatasets.includes(id)) continue; // its own sheet still waits to be recalculated
    if (!d?.fitSpec) {
      set((s) => ({ staleFits: s.staleFits.filter((x) => x !== id) }));
      continue;
    }
    try {
      const { FIT_SUBSET_MISMATCH, fitDataForSpec, statsVersionField, weightRequestFields } =
        await import("../lib/fitselection");
      // Reproduce the fit's RECORDED channels (audit P1 #3), falling back
      // to the live plotted selection for legacy specs — not time/values[0].
      const sel = fitDataForSpec(d, d.fitSpec, get().xKey, get().yKeys, get().seriesOrder);
      const { fitReplayRefusal } = await import("../lib/fitReplayRefusal");
      if (!sel || sel.x.length === 0) {
        throw new Error(fitReplayRefusal(d, d.fitSpec) ?? (d.fitSpec.rowIds !== undefined ? FIT_SUBSET_MISMATCH : "no data"));
      }
      const pairs = dropGapRows(sel.x, sel.y);
      if (pairs.x.length === 0) throw new Error("no finite X/Y pairs are available to fit");
      const tooFew = fitReplayRefusal(d, d.fitSpec, pairs.x.length);
      if (tooFew) throw new Error(tooFew);
      const dy = sel.dy ? pairs.keep.map((i) => sel.dy![i]!) : undefined;
      // MAIN #30: replay the RECORDED starting values / bounds / fixed flags
      // too. Without this the recipe records them while the recompute quietly
      // refits from the registry defaults — a recipe that documents a fit it
      // does not reproduce is worse than one admitting it has no opinion.
      const spec = d.fitSpec;
      // The same automatic starts a Recalculate of the saved result guesses again (lib/fitAutoStart.ts).
      const starts = spec.p0 && spec.autoStart?.length ? await (await import("../lib/fitAutoStart")).replayStarts(spec, pairs.x, pairs.y) : spec.p0;
      // A smeared small-angle fit is smeared again, by the column it recorded (or refuses: lib/fitResolution).
      const { replayResolution } = await import("../lib/fitResolution");
      const smear = replayResolution(d, spec, pairs.keep.map((i) => sel.analysisRows?.[i] ?? i));
      const r = await fitModel({
        model: spec.model,
        x: pairs.x,
        y: pairs.y,
        ...smear,
        ...(dy ? weightRequestFields(spec.weight, dy) : {}),
        ...(starts ? { p0: starts } : {}),
        ...(spec.lower ? { lower: boundsFromWire(spec.lower, -1) } : {}),
        ...(spec.upper ? { upper: boundsFromWire(spec.upper, 1) } : {}),
        ...(spec.fixed ? { fixed: spec.fixed } : {}),
      ...(spec.constraints ? { constraints: spec.constraints } : {}),
        // A legacy spec keeps its own statistics definitions on recompute.
        ...statsVersionField(spec),
      });
      // Validate the complete result before updating even the transient
      // overlay. A malformed response must leave the old fit visibly stale,
      // not show a new curve beside old parameters and provenance.
      const { commitRecomputedFit } = await import("../lib/fitRecompute");
      // #30: stamp the re-run so the workspace distinguishes a HISTORICAL
      // result from one the recalc graph regenerated over changed data.
      commitRecomputedFit(set, get, d, spec, pairs, { yKey: sel.yKey, xKey: sel.xKey }, r, sel.sourceRows, dy, starts);
      refreshFitRefsLater(id, get); // P2.5: fit() columns follow the refit
      // Rows added past the fitted X extent stay out of the refit: said, not silent.
      const outside = (await import("../lib/fitWindowNote")).fitWindowNote(d, spec);
      if (outside) get().setStatus(`refit "${d.name}": ${outside}`);
    } catch (e) {
      get().setStatus(
        `recalc fit failed: ${e instanceof Error ? e.message : "error"}`,
      );
    }
  }
}
