// Step ② of the Peak Wizard: the candidate peaks — auto-find, include/exclude,
// manual add, remove — plus click-on-plot marker editing (interaction plan
// item 5) and the marker overlay. Extracted from usePeakWizard.ts (audit P2.4
// slice 3): that file sat at 467 lines against the 500-line ceiling, and
// direct add + model-table delete + keeping the model's edits with their
// peaks had to be funded by a split, the same move usePeakBaseline.ts and
// usePeakWizardOutput.ts made before it. This hook is the sole owner of
// `candidates`; everything here was already one concern.
//
// DIRECT ADD (slice 3). `addPeakAt(x)` — a plot click, the bridge's onAdd, or
// the "add peak at x =" field — seeds the new candidate from the data around
// x (lib/peakSeed's `seedPeakNear`: snap to a nearby apex unless the click is
// on a slope, half-maximum FWHM), and the model table picks it up as the
// next `p{i}` (it is appended, so no existing peak is renumbered).
//
// EDITS FOLLOW THEIR PEAK. The model table's user edits are keyed `p{i}` by
// INCLUDED-peak index (lib/peakRecipeFit.ts). Every operation that moves an
// included peak's index tells the wizard: removing (x) or excluding a peak
// shifts later peaks down (`peakLeft`; an EXCLUDED peak's own edits are set
// aside by its stable candidate `id`), re-including shifts them up and puts
// its edits back (`peakJoined`). A wholesale new list (Find peaks) keeps the
// edits by index — the recipe semantic.

import { useCallback, useEffect, useRef, useState } from "react";

import { useEscapeSurface } from "../../../lib/escapeStack";
import { tokenOf } from "../../../lib/previewKey";
import { visiblePeakMarkers } from "../../../lib/peakMarkersVisible";
import { seedPeakNear } from "../../../lib/peakSeed";
import { baselineValueAt, plotApexY } from "../../../lib/peakWizardApex";
import type { PeakRecipe } from "../../../lib/peakwizard";
import { fullPlottedX } from "../../../lib/fitselectionActions";
import { peakOverlayArray } from "../../../lib/plotdataExtras";
import { isInsideToolWindow } from "../../../lib/toolwindow";
import type { Dataset, OverlayBinding, Peak } from "../../../lib/types";
import { toast } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { findSourceOf } from "./findSource";
import { recipeFindAll } from "./recipeSteps";

/** A peak candidate on step ②: detected or manually added, toggleable.
 *  `height`/`bg` match `Peak`/`FittedPeak` (lib/types.ts) — apex =
 *  `height + bg` — but relative to `workingY` (the baseline-subtracted
 *  trace `findPeaks` runs on), not the plot's raw coordinates; see
 *  `plotApexY`'s doc for the term that maps back onto the plot. A manually
 *  added peak (`addPeakAt`) gets `bg: 0` — no detector background to
 *  separate out for it. */
export interface CandidatePeak {
  /** Stable for the session (never reused): what an excluded peak's
   *  set-aside model edits are keyed by. */
  id: number;
  center: number;
  height: number;
  bg: number;
  fwhm: number;
  included: boolean;
  manual: boolean;
}

/** The wizard's working segment (usePeakWizard builds it). */
export interface CandidateSegment {
  x: number[];
  gapCount: number;
  sourceCount: number;
  binding: OverlayBinding;
}

interface Inputs {
  active: Dataset | null;
  step: number;
  segment: CandidateSegment | null;
  workingY: number[] | null;
  baseline: (number | null)[] | null;
  find: PeakRecipe["find"];
  /** Which way this dataset's peaks point (a manual peak added on a dip is a dip). */
  direction?: "up" | "down";
  xKey: number | null;
  /** A Find replaced the candidate set: downstream results are stale. */
  onReplaced: () => void;
  /** Included peak `k` (candidate `id`) left the model; `ids` are the included
   *  candidate ids BEFORE. `keep`: set its edits aside (an exclusion). Stable. */
  peakLeft: (k: number, id: number, ids: readonly number[], keep: boolean) => void;
  /** Candidate `id` joined the model as peak `k`; `ids` are the included ids
   *  AFTER. Stable. */
  peakJoined: (k: number, id: number, ids: readonly number[]) => void;
}

let nextCandidateId = 1;
/** Every input a find depends on: its settings and the trace it ran on. */
const findKeyOf = (f: PeakRecipe["find"], seg: CandidateSegment, y: number[]): string => JSON.stringify([f, tokenOf(seg), tokenOf(y)]);
const includedIds = (cs: readonly CandidatePeak[]): number[] => cs.filter((c) => c.included).map((c) => c.id);

/** The Peak analyzer's `ToolWindow` id — shared with PeakWizardPanel so the
 *  Escape pause below can tell focus inside its own frame (R11). */
export const PEAK_WIZARD_WINDOW_ID = "peakwizard";

/** How many INCLUDED candidates precede candidate `i` (its model index). */
const includedIndex = (cs: readonly CandidatePeak[], i: number): number =>
  cs.slice(0, i).filter((c) => c.included).length;

export function usePeakCandidates(inp: Inputs) {
  const { active, step, segment, workingY, baseline, find, direction, xKey, onReplaced, peakLeft, peakJoined } = inp;
  const setPeakOverlay = useApp((s) => s.setPeakOverlay);
  const setPeakWizardEdit = useApp((s) => s.setPeakWizardEdit);
  const [candidates, setCandidates] = useState<CandidatePeak[]>([]);
  /** Peaks the search found beyond the model's cap: left out of the fit, but their data are not (./peakFitWindowRule). */
  const [cappedOut, setCappedOut] = useState<{ center: number; fwhm: number }[]>([]);
  /** The XRD search refused features still in the data (./peakFitWindowRule `fitsWindowsOnly`). */
  const [setAside, setSetAside] = useState(false);
  const [findBusy, setFindBusy] = useState(false);
  const [findError, setFindError] = useState<string | null>(null);
  // Workbench shell vocabulary (../workbench): Find stays a button (plus the
  // one automatic find on entering step 2), so the candidate list is the last
  // find's answer, hand-edited. `foundKey` names the settings and the working
  // trace that answer was computed for; once either moves on it is OUT OF DATE
  // (`findStale`: the step says so), never silently re-found.
  const [foundKey, setFoundKey] = useState<string | null>(null);
  const [findRefused, setFindRefused] = useState(false);
  // Click-on-plot marker editing (item 5): Escape pauses the mode without
  // leaving step ②; re-entering the step (or any step change and back) resets
  // it, so the pause never outlives the step it was raised on.
  const [editSuppressed, setEditSuppressed] = useState(false);

  // The ops below read and write the list through this ref so each one can
  // tell the wizard which INCLUDED index moved (a functional setState updater
  // must stay pure, so the remap cannot live inside one), and so two ops in
  // one tick still see each other's result.
  const listRef = useRef(candidates);
  listRef.current = candidates;
  const commit = useCallback((next: CandidatePeak[]) => {
    listRef.current = next;
    setCandidates(next);
  }, []);

  // ② Find peaks on the corrected segment; markers overlay on the full x.
  // `override`: the find settings to use INSTEAD of the recipe's — step ②'s
  // Advanced "Find again" patches the recipe and finds in one gesture, and
  // this closure still holds the pre-patch `find` at that moment.
  //
  // A late answer is DROPPED when it is no longer this panel's to land: a newer
  // find superseded it (`findSeq`), the working segment changed under it (a new
  // dataset or range: it was computed on the old trace), the user edited the
  // list by hand while it ran (`dropRunningFind`), or, for the automatic find
  // on entering step 2 (`auto`), the list already holds peaks.
  const findSeq = useRef(0);
  const dropRunningFind = useCallback(() => {
    findSeq.current++;
    setFindBusy(false);
  }, []);
  const segmentRef = useRef(segment);
  segmentRef.current = segment;
  const runFind = useCallback(async (override?: PeakRecipe["find"], opts?: { auto?: boolean }) => {
    if (!active || !segment || !workingY) return;
    const id = ++findSeq.current;
    setFindBusy(true);
    setFindError(null);
    setFindRefused(false);
    try {
      if (segment.x.length === 0) {
        setFindRefused(true);
        throw new Error("no finite X/Y pairs are available to analyze");
      }
      if (segment.gapCount > 0) {
        toast(`${segment.gapCount} of ${segment.sourceCount} rows are gaps; they were excluded from peak analysis.`);
      }
      // Shared with the batch runner (./recipeSteps).
      const { peaks: found, rest, setAside: refused } = await recipeFindAll(segment.x, workingY, override ?? find, findSourceOf(active, segment.binding.yKey));
      if (findSeq.current !== id || segmentRef.current !== segment) return;
      if (opts?.auto && listRef.current.length > 0) return;
      setSetAside(refused);
      setCappedOut(rest.map((p) => ({ center: p.center, fwhm: p.fwhm })));
      commit(found.map((p: Peak) => ({
        id: nextCandidateId++,
        center: p.center, height: p.height, bg: p.bg, fwhm: p.fwhm, included: true, manual: false,
      })));
      setFoundKey(findKeyOf(override ?? find, segment, workingY));
      onReplaced();
    } catch (e) {
      if (findSeq.current !== id || segmentRef.current !== segment) return;
      setFindError(e instanceof Error ? e.message : "peak find failed");
    } finally {
      // Only the newest find owns the busy flag; a superseded one leaves it to its successor.
      if (findSeq.current === id) setFindBusy(false);
    }
  }, [active, segment, workingY, find, commit, onReplaced]);
  const findStale =
    foundKey !== null && candidates.length > 0 && !!segment && !!workingY && foundKey !== findKeyOf(find, segment, workingY);

  // Keep the marker overlay in sync with the included candidates. M3
  // review finding (same latent bug as usePeaks.ts's L1/L2, third call
  // site): a raw `p.height` is NOT the plot apex — see
  // lib/peakWizardApex.ts's doc; `plotApexY`/`baselineValueAt` map it back.
  useEffect(() => {
    if (!active || candidates.length === 0) return;
    const included = candidates.filter((c) => c.included);
    setPeakOverlay({
      datasetId: active.id,
      // No segment: the markers were placed on the plot's X column (above), so
      // bind them there; -1 is no curve, which placement puts on the plot's X.
      binding: segment?.binding ?? { yKey: -1, xKey },
      y: peakOverlayArray(
        fullPlottedX(active.data, xKey),
        included.map((p) => ({
          center: p.center,
          height: plotApexY(p.height, p.bg, baselineValueAt(p.center, segment?.x ?? [], baseline)),
        })),
      ),
    });
  }, [active, candidates, setPeakOverlay, xKey, segment, baseline]);

  const togglePeak = (i: number) => {
    const cs = listRef.current;
    const c = cs[i];
    if (!c) return;
    dropRunningFind();
    const k = includedIndex(cs, i);
    const next = cs.map((x, j) => (j === i ? { ...x, included: !x.included } : x));
    if (c.included) peakLeft(k, c.id, includedIds(cs), true);
    else peakJoined(k, c.id, includedIds(next));
    commit(next);
  };
  // R9: memoized (not plain closures) so their identity — and therefore the
  // `peakWizardEdit` bridge effect below that lists them as deps — stays
  // STABLE across a re-render that changes neither `segment`/`workingY` nor
  // `candidates`. PlotViewport.tsx's create effect keys off `peakWizardEdit`
  // and rebuilds the WHOLE uPlot instance on any identity change, so an
  // unrelated re-render (e.g. patching an unrelated recipe field) must never
  // manufacture a new bridge object — see usePeakWizard.test.ts's "does not
  // push a new peakWizardEdit bridge on an unrelated re-render" regression.
  const removePeak = useCallback((i: number) => {
    const cs = listRef.current;
    if (!cs[i]) return;
    dropRunningFind();
    if (cs[i].included) peakLeft(includedIndex(cs, i), cs[i].id, includedIds(cs), false);
    commit(cs.filter((_, j) => j !== i));
  }, [peakLeft, commit, dropRunningFind]);
  const addPeakAt = useCallback(
    (at: number) => {
      if (!segment || !workingY || segment.x.length === 0) return;
      const seed = seedPeakNear(segment.x, workingY, at, direction);
      if (!seed) return;
      dropRunningFind();
      // Appended: it becomes the LAST included peak, so no index moves.
      commit([...listRef.current, { id: nextCandidateId++, ...seed, bg: 0, included: true, manual: true }]);
    },
    [segment, workingY, direction, commit, dropRunningFind],
  );
  /** Delete the model's peak `k` (its k-th INCLUDED candidate) — the model
   *  table's per-peak "×", the same removal as step ②'s. */
  const removeModelPeak = (k: number) => {
    let seen = -1;
    const i = listRef.current.findIndex((c) => c.included && ++seen === k);
    if (i >= 0) removePeak(i);
  };

  // Click-on-plot marker editing (interaction item 5, deferred from closed
  // gap #31): live only while step ② is showing, a dataset is active, and
  // Escape hasn't paused it. `addPeakAt`/`removePeak` above are the SAME
  // functions the manual "+ Add" field and the candidate table's "×" button
  // use — no parallel state model. The store only carries a thin, disposable
  // projection (visible marker positions + these two callbacks) so
  // PlotStage's plugin can hit-test a click without its own copy of the list.
  const markerEditActive = step === 1 && !!active && !editSuppressed;

  // Escape pauses the mode (mirrors useGadgetChip's Escape-to-dismiss) without
  // navigating away from step ②; re-entering the step below un-pauses it.
  //
  // Residual R11: this used to be a bare window-bubble listener that
  // `preventDefault()`ed from ANY focus, so it out-ranked an open menu (the
  // escapeStack walk re-reads `defaultPrevented`) and stole keystrokes aimed at
  // other windows. It now sits on the shared ladder (lib/escapeStack.ts) twice,
  // both registered only while there is something to pause, so the SECOND
  // Escape (mode already paused) closes the Analyzer as usual:
  //  - `window` tier, only while focus is inside the Analyzer's own frame.
  //    Registered on reaching step ②, i.e. after the host `ToolWindow`, so it
  //    is offered the key first and the host does not close on the same key.
  //  - `selection` tier otherwise — focus on the plot being clicked, or on
  //    <body>. That is below every open menu, window and workspace, exactly
  //    like the Stage's other armed modes.
  const pauseEdit = () => {
    setEditSuppressed(true);
    return true;
  };
  useEscapeSurface("window", (e) => isInsideToolWindow(e.target, PEAK_WIZARD_WINDOW_ID) && pauseEdit(), markerEditActive);
  useEscapeSurface("selection", pauseEdit, markerEditActive);

  // Any step change resets the pause — so it never outlives the visit to ②
  // that raised it, and returning to ② always starts un-paused.
  useEffect(() => {
    setEditSuppressed(false);
  }, [step]);

  // Push the current bridge into the store whenever markerEditActive,
  // candidates, or addPeakAt/removePeak's own identity change (R9) — so a
  // stale segment/workingY closure can never desync `addPeakAt` from the
  // manual "+ Add" field, WITHOUT re-pushing (forcing a full PlotViewport/
  // uPlot rebuild) on every unrelated re-render; unmount always clears it.
  // M3: hit-test markers use the SAME `plotApexY` mapping the overlay draw
  // above uses — a click must land on what's actually drawn.
  useEffect(() => {
    setPeakWizardEdit(
      markerEditActive
        ? {
            // N4: only INCLUDED candidates pay for the linear-scan baseline
            // lookup below (excluded ones' `height` is never read); the array
            // itself stays full-length since `removePeak(index)` depends on
            // ORIGINAL indices.
            markers: visiblePeakMarkers(
              candidates.map((c) =>
                c.included
                  ? { ...c, height: plotApexY(c.height, c.bg, baselineValueAt(c.center, segment?.x ?? [], baseline)) }
                  : c,
              ),
            ),
            addPeakAt,
            removePeak,
          }
        : null,
    );
  }, [markerEditActive, candidates, addPeakAt, removePeak, setPeakWizardEdit, segment, baseline]);
  useEffect(() => () => setPeakWizardEdit(null), [setPeakWizardEdit]);

  return {
    candidates,
    /** Found peaks that are not in the model: the ones past the cap and the ones unticked. */
    leftOut: [...cappedOut, ...candidates.filter((c) => !c.included)],
    setAside,
    clearCandidates: () => {
      setCappedOut([]);
      setSetAside(false);
      setFoundKey(null);
      commit([]);
    },
    findBusy,
    findError,
    findRefused,
    findStale,
    runFind,
    togglePeak,
    removePeak,
    removeModelPeak,
    addPeakAt,
    markerEditActive,
  };
}
