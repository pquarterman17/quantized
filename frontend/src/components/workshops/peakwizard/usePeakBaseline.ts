// Step ① of the Peak Wizard: run the configured auto-baseline over the working
// segment and publish the overlay onto the FULL plot x.
//
// Extracted from `usePeakWizard.ts` verbatim (P3.5) — that file sat at 499
// against the general 500-line .ts ceiling, so the recently-used wiring it
// needed had to be funded by a split rather than a bigger number. This is the
// cohesive unit to take: one effect, one concern (baseline for the current
// segment), and every piece of state it writes is written by nothing else.
// The busy/error/result triple is returned rather than passed in, so the
// ownership is visible at the call site instead of being three more setters
// threaded down.

import { useCallback, useEffect, useRef, useState } from "react";

import type { PeakRecipe } from "../../../lib/peakwizard";
import type { BaselineOverlay, Dataset, OverlayBinding } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { segmentToFullRows } from "./modelFitOverlay";
import { recipeBaseline as runRecipeBaseline } from "./recipeSteps";

/** The `cutRange` result the wizard works on: the in-range x/y plus the
 *  ANALYSIS-view row indices they came from (modelFitOverlay's `segmentRows`
 *  maps those to full rows). */
export interface WorkingSegment {
  x: number[];
  y: number[];
  kept: number[];
  /** The Y and its own X the segment was cut from (overlays record it). */
  binding: OverlayBinding;
}

export interface PeakBaselineState {
  baseline: (number | null)[] | null;
  baselineBusy: boolean;
  baselineError: string | null;
}

function digest(v: readonly (number | null)[]): string {
  let s = 0;
  let w = 0;
  for (let i = 0; i < v.length; i++) {
    const n = v[i] ?? 0;
    s += n;
    w += n * (i + 1);
  }
  return `${v.length}:${s}:${w}`;
}

/** What the estimate depends on, by VALUE. A dataset write that leaves the
 *  working trace alone (publishing the fit to the peak table swaps the
 *  dataset record) must not re-run the baseline: that threw away the landed
 *  model fit (its key includes the baseline-subtracted trace) the moment the
 *  user published it. */
function segmentKey(active: Dataset | null | undefined, segment: WorkingSegment | null): string | null {
  if (!active || !segment) return null;
  return JSON.stringify([active.id, digest(segment.x), digest(segment.y), digest(segment.kept), segment.binding]);
}

export function usePeakBaseline(
  active: Dataset | null | undefined,
  segment: WorkingSegment | null,
  recipeBaseline: PeakRecipe["baseline"],
  setBaselineOverlayRaw: (v: BaselineOverlay | null) => void,
  direction: "up" | "down" = "up", // dips: the baseline is estimated under the turned-over trace (./recipeSteps)
): PeakBaselineState {
  // The estimate is a PREVIEW. A committed model fit's fitted background
  // (`fitOf`) is a result saved with the figure: reopening the wizard never
  // clears or replaces it (lanes C/K review 3 R3). A new model fit replaces
  // it together with its curve (useModelFit).
  const setBaselineOverlay = useCallback((v: BaselineOverlay | null) => {
    if (!useApp.getState().baselineOverlay?.fitOf) setBaselineOverlayRaw(v);
  }, [setBaselineOverlayRaw]);
  // The estimate is kept WITH the segment it was computed for, and handed out
  // only while that is still the segment (slice 3): between a range change
  // and this effect's reset, the old range's baseline must not be subtracted
  // from the new range's y — "Fit this range" finds peaks the moment a
  // baseline is present, so the old one would be used.
  const segKey = segmentKey(active, segment) && `${segmentKey(active, segment)}|${direction}`;
  const latest = useRef({ active, segment, direction });
  latest.current = { active, segment, direction };
  const [result, setResult] = useState<{ key: string | null; baseline: (number | null)[] } | null>(null);
  const baseline = result && result.key === segKey ? result.baseline : null;
  const [baselineBusy, setBaselineBusy] = useState(false);
  // Same for a failure: an old range's error must not cancel the new range's find.
  const [failure, setFailure] = useState<{ key: string | null; message: string } | null>(null);
  const baselineError = failure && failure.key === segKey ? failure.message : null;

  // ① Baseline on the working segment; overlays onto the FULL plot x.
  useEffect(() => {
    const { active, segment } = latest.current;
    setResult(null);
    setFailure(null);
    // A cancelled run never clears busy itself (its `finally` is skipped), so
    // every run starts from not-busy — switching to "none" mid-estimate used
    // to leave "estimating baseline…" up for good.
    setBaselineBusy(false);
    if (!active || !segment || segment.x.length === 0) {
      setBaselineOverlay(null);
      return;
    }
    if (recipeBaseline.method === "none") {
      setBaselineOverlay(null);
      return;
    }
    let cancelled = false;
    setBaselineBusy(true);
    const activeId = active.id;
    const b = recipeBaseline;
    void (async () => {
      try {
        // #38 deferred edge: auto-baseline must never run on the small
        // preview — resolve the active dataset's full data first (a no-op
        // if it isn't pending). The working `segment` itself is unaffected
        // (recomputed reactively once `active` swaps), so this only guards
        // the eagerly-fired first step.
        const ds = await useApp.getState().resolveDataset(activeId);
        if (cancelled) return;
        if (!ds) {
          // A terminal outcome like any failure (an armed "Fit this range"
          // find waits on exactly these), never a silent stop.
          setFailure({ key: segKey, message: "the dataset is no longer available" });
          return;
        }
        // Shared with the batch runner (./recipeSteps): one meaning of the
        // recipe's baseline. Never null here — "none" returned above.
        const est = (await runRecipeBaseline(segment.x, segment.y, b, latest.current.direction)) ?? [];
        if (cancelled) return;
        setResult({ key: segKey, baseline: est });
        // Segment point i is ANALYSIS row kept[i]; with excluded or
        // filtered-out rows that is not full row kept[i] (slice-3 fix: the
        // preview used to drift one row per dropped row ahead of it).
        setBaselineOverlay({ datasetId: ds.id, binding: segment.binding, y: segmentToFullRows(est, ds, segment.kept) });
      } catch (e: unknown) {
        if (!cancelled) setFailure({ key: segKey, message: e instanceof Error ? e.message : "baseline failed" });
      } finally {
        if (!cancelled) setBaselineBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [segKey, recipeBaseline, direction, setBaselineOverlay]);

  return { baseline, baselineBusy, baselineError };
}
