// "Label peaks": turns the found (or fitted) peaks into ordinary, editable annotations. Split out of
// usePeaks.ts for its module ceiling; the body is unchanged except that a DIP (negative height) is
// labelled below its lowest point instead of above it.

import { useCallback } from "react";

import { limOr } from "../../../lib/axisLimFields";
import { livePlot } from "../../../lib/livePlot";
import { planLiveLabels } from "../../../lib/peakLabelLive";
import { withHeight } from "../../../lib/peakFitReview";
import { placeLabels, renderLabelTemplate, DEFAULT_LABEL_TEMPLATE } from "../../../lib/peakLabels";
import { DEFAULT_REFERENCE_TOLERANCE, usesReferenceTokens } from "../../../lib/peakPhaseMatch";
import type { Dataset, MultiFitResult, Peak } from "../../../lib/types";
import { wavelengthFromMetadata } from "../../../lib/xrdWavelength";
import { selectionItemForTool } from "../../../store/analysisSelection";
import { toast } from "../../../store/toasts";
import type { useApp } from "../../../store/useApp";
import { askParams } from "../../overlays/ParamDialog";
import { peakInputs } from "./peakInputs";
import { labelFailureMessage, nextLabelGroupId, rejectIfHistoryBatchRunning } from "./peakLabelGuards";
import { finiteRange } from "./peakRanges";
import { referenceForPeaks } from "./referenceLabels";

/** `v` held inside the view range `[a, b]` (either order); a non-finite bound leaves it alone. */
function clampTo(v: number, [a, b]: readonly [number, number]): number {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return Number.isFinite(lo) && Number.isFinite(hi) ? Math.min(hi, Math.max(lo, v)) : v;
}

/** The y a label is placed from. A peak: its fitted apex. A dip: the lower of the fitted apex and the data under its own
 *  width, because a fit that stops short of a deep band would put the label (below the apex) on the curve. */
function dipApex(p: { center: number; fwhm: number; height: number; bg: number }, x: readonly number[], y: readonly number[]): number {
  const apex = p.height + p.bg;
  if (!(p.height < 0)) return apex;
  const half = Number.isFinite(p.fwhm) && p.fwhm > 0 ? p.fwhm : 0;
  let low = apex;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]! - p.center) <= half && Number.isFinite(y[i]!) && y[i]! < low) low = y[i]!;
  return low;
}

/** `app`: the store's `getState`, handed in by the caller (an imperative read at click time, never at render). */
export function usePeakLabels(
  active: Dataset | null, peaks: Peak[], fitResult: MultiFitResult | null, app: typeof useApp.getState,
) {
  return useCallback(async (selectedIndices?: ReadonlySet<number>) => {
    if (!active) return;
    // L5: refuse up front if another history batch (e.g. an in-flight
    // "import as a new version") is already running — see
    // `rejectIfHistoryBatchRunning`'s doc for why this is reachable and why
    // it's a cooperative pre-flight check, not a hard lock.
    if (rejectIfHistoryBatchRunning(app().historySuppressed)) return;

    // RULING 7 (as extended by the peak-selection follow-up, RULING 3):
    // FITTED peaks when a fit result exists, otherwise DETECTED — never
    // both. `selectedIndices` (indices into whichever of those is active)
    // narrows it to a user-driven subset when given.
    const source: { center: number; height: number; fwhm: number; area: number | null; bg: number }[] =
      fitResult && fitResult.peaks.length > 0 ? fitResult.peaks : peaks;
    if (source.length === 0) {
      toast("Find (or fit) peaks before labeling.", "danger");
      return;
    }
    // Keep each peak's ORIGINAL index (matching the table's "#" column and
    // the `{index}` template token, lib/peakLabels.ts) even when filtering
    // to a subset — a selection of peaks #2 and #4 should still render as
    // "2"/"4", not renumber to "1"/"2".
    const indexed = source.map((p, i) => ({ p, i }));
    const standing = new Set(withHeight(source));
    const chosen = selectedIndices && selectedIndices.size > 0
      ? indexed.filter(({ i }) => selectedIndices.has(i))
      : indexed.filter(({ p }) => standing.has(p)); // a fitted peak of no height marks nothing: only on request
    if (chosen.length === 0 && !selectedIndices?.size) {
      toast("No fitted peak has a height: there is nothing to label.", "danger");
      return;
    }
    if (chosen.length === 0) {
      // Defensive only: PeaksPanel resets its selection whenever `peaks`/
      // `fitResult` change reference (RULING 2), so a selection that no
      // longer matches `source` shouldn't reach here — but never label
      // silently-wrong peaks if it somehow does.
      toast("Selection no longer matches the current peaks — try again.", "danger");
      return;
    }

    const values = await askParams("Label peaks", [
      {
        key: "template",
        label: "Template",
        type: "text",
        default: DEFAULT_LABEL_TEMPLATE,
        hint: "{center} {height} {fwhm} {area} {index} {hkl} {phase} — unknown tokens pass through literally",
      },
      { key: "precision", label: "Decimals", type: "number", default: 2 },
      // Gap #12: {hkl}/{phase} come from the nearest XRD reference stick this close.
      { key: "tolerance", label: "{hkl}/{phase} match within (° 2θ)", type: "number", default: DEFAULT_REFERENCE_TOLERANCE },
    ], { confirmLabel: "Label" });
    if (!values) return; // cancelled — creates nothing (RULING 7's guard)

    // L3: match the sibling fit actions' (fitTogether/fitEach) error-
    // surfacing pattern — every entry point calls this with `void`, so an
    // uncaught rejection here would fail utterly silently (no labels, no
    // toast, nothing).
    //
    // Partial outcome: a throw INSIDE withHistoryBatch lands after some
    // labels are on the plot — `landed`/`total` feed `labelFailureMessage`.
    let landed = 0;
    let total = 0;
    let historyLabel = "";
    const seqBefore = app().history.at(-1)?.seq;
    const plotId = app().activeId; // annotations land on the focused plot: it must still be this one
    try {
      const template =
        typeof values.template === "string" && values.template.trim().length > 0
          ? values.template
          : DEFAULT_LABEL_TEMPLATE;
      const precisionRaw = Number(values.precision);
      // L4: clamp BOTH ends. `toFixed` throws `RangeError` above 100 (in
      // practice anything past ~10 is unreadable anyway) — an unclamped
      // high value used to silently abort the whole run (see L3 above).
      const precision = Number.isFinite(precisionRaw)
        ? Math.min(10, Math.max(0, Math.round(precisionRaw)))
        : 2;

      // #38 deferred edge: resolve the active dataset's full data (a no-op
      // if it isn't pending) before reading the plotted x/y ranges
      // placement is based on — never the RAW dataset in a way that could
      // be mutated; this is a READ ONLY lookup (RULING 4).
      const ds = await app().resolveDataset(active.id);
      // M4 review finding: this used to be a bare silent return — unlike
      // every other failure path in this action (the L3 try/catch below,
      // the empty-source/blank-template guards), a dataset that stops
      // resolving while the dialog was open flipped the button back from
      // "Labeling…" with zero feedback. Toast, same as the rest.
      if (!ds) {
        toast("Could not load the dataset to label — try again.", "danger");
        return;
      }
      const st = app();
      const item = selectionItemForTool("peaks", ds.id);
      const { x, y } = peakInputs(ds, item?.xKey ?? st.xKey, item?.yKeys ?? st.yKeys, st.seriesOrder, item);
      // N3 review finding: use the LIVE view (xLim/yLim), not the full
      // data range, when the user has zoomed in — placement was computed
      // against the FULL data range regardless of zoom, so a small percent-
      // of-full-range offset could exceed the entire visible window at any
      // real zoom level; `annotationPlugin` then skips the resulting
      // off-canvas annotation, so the run reported success while the user
      // saw nothing. Falls back to the full data range exactly as before
      // when the axis is on autoscale (`xLim`/`yLim` null) — P3: on a
      // log/reciprocal axis, that fallback is POSITIVE-only, matching how
      // the plot's own scale picks its floor (`fullYExtents`,
      // lib/uplotOpts.ts) — an explicit `yLim` is trusted as-is (a real
      // log-scaled view can never legitimately hold a non-positive bound).
      const yNeedsPositive = st.yScale === "log" || st.yScale === "reciprocal";
      const xRange = limOr(st.xLim, finiteRange(x)); // a half-open limit's auto side: the data's
      const dataY = finiteRange(y, yNeedsPositive);
      // The autoscaled axis stands a little beyond the data. A dip that IS the data's lowest point has room under it there,
      // so its label goes below it, not up into the band (a linear axis only: the others pick their own floor).
      const roomY = dataY && !st.yLim && st.yScale === "linear" && chosen.some(({ p }) => p.height < 0)
        ? ([dataY[0] - 0.06 * (dataY[1] - dataY[0]), dataY[1] + 0.06 * (dataY[1] - dataY[0])] as [number, number])
        : dataY;
      const yRange = limOr(st.yLim, roomY);

      // L1 CRITICAL (review): a peak's apex y is `height + bg`, NEVER
      // `height` alone — `height` is measured ABOVE background by the
      // backend for BOTH sources (`calc/peaks.py`'s `find_peaks_robust`
      // AND the fit routines). `overlayFitted` above already applies this
      // for the fitted-peak marker overlay; `labelPeaks` must use the same
      // formula for both branches, or every label on a backgrounded
      // dataset (i.e. any real XRD pattern) lands far below the peak it
      // names.
      // Gap #12/#20: {hkl}/{phase} come from the backend matcher (./referenceLabels).
      const tol = Number(values.tolerance);
      const tolerance = Number.isFinite(tol) && tol >= 0 ? tol : DEFAULT_REFERENCE_TOLERANCE;
      const refs = usesReferenceTokens(template)
        ? await referenceForPeaks(chosen.map(({ p }) => p.center), st.refLines, tolerance, wavelengthFromMetadata(ds.data.metadata), xRange)
        : null;
      if (refs && "problem" in refs) { toast(refs.problem, "danger"); return; }
      const rendered = chosen.map(({ p, i }, k) => ({
        label: renderLabelTemplate(template, { ...p, ...(refs?.[k] ?? null) }, i, precision),
        // A dip's label goes below it. A fitted apex beyond the data (a line shape deeper than a saturated band) would put the
        // label outside the plot, over the axis: its anchor is kept inside the view, where the label then fits.
        point: { x: p.center, y: clampTo(dipApex(p, x, y), yRange), below: p.height < 0 },
        strength: Math.abs(p.height), // over its own background: who is placed first, who is left out
      }));

      // L7: a template that renders blank for a peak (e.g. `{area}` on a
      // detected peak — always `area: null` — or `{fwhm}` on a
      // fit-in-progress placeholder) must never create an invisible blank
      // annotation. If EVERY peak's label comes out blank, create nothing
      // at all — no annotations, no undo entry either.
      const kept = rendered.filter((r) => r.label.trim().length > 0);
      if (kept.length === 0) {
        toast("Nothing to label — the template rendered blank for every peak.", "danger");
        return;
      }
      const skipped = rendered.length - kept.length;
      if (skipped && usesReferenceTokens(template)) toast(`${skipped} peak${skipped === 1 ? " has" : "s have"} no reference reflection within ${tolerance}° and ${skipped === 1 ? "was" : "were"} left unlabeled.`);

      const labels = kept.map((r) => r.label);
      const points = kept.map((r) => r.point);
      // O3 review finding: a log intensity axis is the STANDARD XRD view
      // this feature targets — pass the live `yScale` so offsets are
      // computed as a sensible visual distance on THAT scale, not always
      // linear data units (a linear offset near a log axis's top decade is
      // negligible; the same offset near a weak peak can be several
      // decades too tall).
      // On the live plot every dot goes at its peak and only the text varies (horizontal, or all vertical): lib/peakLabelLive.
      // Without one (no plot on screen) the older placement stands.
      const live = livePlot();
      const lp = live && st.yScale !== "reciprocal" ? planLiveLabels(live, kept.map((r) => ({ text: r.label, center: r.point.x, dip: r.point.below, strength: r.strength }))) : null;
      const placements = lp ? null : placeLabels(points, labels, xRange, yRange, st.yScale);
      const shown = kept.flatMap((_r, i) => (lp && !lp.notes[i] ? [] : [i]));
      if (lp && lp.leftOut > 0) {
        toast(`${lp.leftOut} of ${kept.length} label${kept.length === 1 ? " was" : "s were"} left out: no room clear of the curve, the other labels, the legend, notes and tables, and the frame (the weakest peaks go first). A larger Y range gives room.`, "danger");
      }
      if (shown.length === 0) return;

      // RULING 1/2/3: ordinary annotations via addAnnotation +
      // updateAnnotation (never a new decoration model), one shared groupId
      // for the run, the whole batch folded into ONE undo entry via
      // withHistoryBatch.
      const groupId = nextLabelGroupId();
      total = shown.length;
      historyLabel = `label ${shown.length} peak${shown.length === 1 ? "" : "s"}`;
      // P4 review finding, round 6: the ONLY re-check that matters is the one
      // immediately before withHistoryBatch itself, with NO await between
      // check and call — resolveDataset above is a real async round trip
      // (#38 deferred edge), and another batch (e.g. relink.ts's
      // importChangedAsNewVersion) can start at any point during it. A check
      // placed earlier (e.g. right after the dialog closes, before
      // resolveDataset) leaves that entire fetch window unguarded: a batch
      // starting mid-fetch would still make it all the way to
      // withHistoryBatch and get folded into the import's single undo entry
      // — exactly what L5 exists to prevent. Every synchronous step between
      // this check and the call below (peakInputs/finiteRange/placeLabels)
      // has no await, so this is the last possible moment to catch it.
      if (rejectIfHistoryBatchRunning(app().historySuppressed)) return;
      if (app().activeId !== plotId) {
        toast("The graph changed while the labels were being prepared — nothing was labeled.", "danger");
        return;
      }
      await app().withHistoryBatch(historyLabel, async (token) => {
        const store = app();
        for (const i of shown) {
          const note = lp?.notes[i];
          const pos = note ?? placements?.[i] ?? points[i]!;
          const id = store.addAnnotation(pos.x, pos.y, labels[i]!, token);
          landed++;
          store.updateAnnotation(id, { groupId, ...(note ? { look: note.look } : {}) }, token);
        }
      });
    } catch (e: unknown) {
      // withHistoryBatch's `finally` has already recorded the batch entry (if
      // any label landed) by the time the rejection reaches here, so whether
      // Undo covers the partial run is read off the history, never assumed.
      const top = app().history.at(-1);
      const undoable = top !== undefined && top.seq !== seqBefore && top.label === historyLabel;
      toast(labelFailureMessage(e, landed, total, undoable), "danger");
    }
  }, [active, peaks, fitResult, app]);
}
