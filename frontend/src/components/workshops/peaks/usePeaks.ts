// Peaks workshop — state hook. Auto-finds peaks in the active dataset's first
// channel via /api/peaks/find and pushes markers into the store as a plot
// overlay. Also exposes two fit actions over the detected peaks: fitTogether
// (simultaneous /api/peaks/fit-multi) and fitEach (independent /api/peaks/fit
// per peak). Re-runs find — and clears any fit — when the active dataset changes.
//
// fitEach per-peak progress + cancel (P0.4 feedback/cancel audit tail,
// 2026-07-26): ONE pendingOps entry (store/pendingOps.ts) whose label ticks
// "Fitting peak i/N…"; its `cancel` callback makes StatusBar show a Cancel
// affordance. Cancel mirrors the import batch (store/importDatasets.ts
// `runImport`, P3.4 slice 1): the loop stops before the NEXT peak, peaks
// already fit keep their results — never a rollback, never an abort of the
// in-flight request (a small windowed NLLS call, not worth an AbortSignal).

import { useCallback, useEffect, useRef, useState } from "react";

import { findPeaks, findXrdPeaks, fitMultiPeak, type FindXrdBody, type RejectedPeak, type XrdSourceInfo } from "../../../lib/api/peaks";
import { postBySource } from "../../../lib/fitSource";
import { placeLabels, renderLabelTemplate, DEFAULT_LABEL_TEMPLATE } from "../../../lib/peakLabels";
import { DEFAULT_REFERENCE_TOLERANCE, usesReferenceTokens } from "../../../lib/peakPhaseMatch";
import { wavelengthFromMetadata } from "../../../lib/xrdWavelength";
import { referenceForPeaks } from "./referenceLabels";
import { peakTableMatchesData, peakTableToFitResult } from "../../../lib/peakTableFit";
import { peakOverlayArray } from "../../../lib/plotdataExtras";
import { rowStateIdentity } from "../../../lib/rowstate";
import type { Dataset, FittedPeak, MultiFitResult } from "../../../lib/types";
import { peakBinding, peakInputs, peakTableMatchesInputs, type PeakInputs } from "./peakInputs";
import { labelFailureMessage, nextLabelGroupId, rejectIfHistoryBatchRunning } from "./peakLabelGuards";
import { showTogetherCurve } from "./peakFitCurve";
import { runFitEach } from "./peakFitEach";
import { planFind } from "./peakXrd";
import { fitLines, refusalFor } from "./peakSource";
import { usePeakKa2Pref } from "../../../store/peakKa2Pref";
import { usePeakXrdSearch } from "../../../store/peakXrdSearch";
import { usePeakWeightPref } from "../../../store/peakWeightPref";
import { usePeakBgPref } from "../../../store/peakBgPref";
import { multiFitBody, togetherReview } from "./peakFitTogetherReview";
import { fitFingerprint, type PeakReview } from "../../../lib/peakFitReview";
import { fmtNum } from "../../../lib/format";
import { usePeakManualEdits } from "./usePeakManualEdits";
import { finiteRange } from "./peakRanges";
import { limOr } from "../../../lib/axisLimFields";
import { findOverrides, type PeakFindParams } from "./peakFindParams";
import { useDetectedPeakCuration } from "./useDetectedPeakCuration";
import { askParams } from "../../overlays/ParamDialog";
import { confirmPeaksRefit, publishFitResult, setPeakExcluded } from "../../../store/peakTables";
import { beginOp, endOp, updateOp } from "../../../store/pendingOps";
import { toast } from "../../../store/toasts";
import { selectionItemForTool } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { usePeakAnalysisSelection } from "./usePeakAnalysisSelection";
import type { PeakFindRequest, PeakFitOptions, PeaksState } from "./peakTypes";
export type { PeakFindRequest, PeakFitOptions, PeaksState } from "./peakTypes";

export function usePeaks(find?: PeakFindRequest): PeaksState {
  const { active, activeId, selected, xKey, yKeys, seriesOrder } = usePeakAnalysisSelection();
  const setPeakOverlay = useApp((s) => s.setPeakOverlay);
  const { peaks, clearDetectedPeaks, setFoundPeaks, addDetectedPeakAt, removeDetectedPeaks } =
    useDetectedPeakCuration(activeId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fitResult, setFitResult] = useState<MultiFitResult | null>(null);
  const [review, setReview] = useState<PeakReview | null>(null);
  const [rejected, setRejected] = useState<RejectedPeak[]>([]);
  const [xrdInfo, setXrdInfo] = useState<XrdSourceInfo | null>(null); // the source lines the XRD search used
  const ka2On = usePeakKa2Pref((s) => s.on);
  const anode = usePeakKa2Pref((s) => s.anode);
  const xrdSearch = usePeakXrdSearch((s) => (activeId ? s.byId[activeId] : undefined));
  const [fitting, setFitting] = useState(false);
  const [fitError, setFitError] = useState<string | null>(null);
  // Fit-run sequence: a dataset/data/find change below (or a newer fit) bumps
  // it, so a fit still in flight can never land on what the user moved to.
  const fitRunRef = useRef(0);
  // The find settings a fit was made under (lane WB4): applying different ones
  // ("Find again") leaves the fit on screen but marks it out of date.
  const [fitFind, setFitFind] = useState<string | null>(null);

  // The auto-detect effect's REAL inputs (audit P2.1): not the whole `active` object, whose every write
  // (this feature's own `peakTable` publish included) would re-run the search and reset the fit. These are
  // what `peakInputs` reads: `rowStateIdentity` (exclusions, local filter, data) plus `channelRoles`.
  const [rowExclusions, rowFilter, activeData] = rowStateIdentity(active);
  const activeRoles = active?.channelRoles;
  const activeTable = active?.peakTable ?? null;
  // Only CHANGED settings go on the wire; a string key keeps the effect's deps stable.
  const findExtras = JSON.stringify(find ? findOverrides(find.params) : {});
  const findSeq = find?.seq ?? 0;
  const fitOutOfDate = fitResult !== null && fitResult.peaks.length > 0 && fitFind !== null && fitFind !== findExtras;

  // A fit belongs to its data: a data / channel change forgets the find settings it was made under
  // (declared before the find effect, which re-seeds it for a restored table).
  useEffect(() => setFitFind(null), [activeId, activeData, rowExclusions, rowFilter, activeRoles, xKey, yKeys, seriesOrder, selected]);

  useEffect(() => {
    let cancelled = false;
    fitRunRef.current++;
    clearDetectedPeaks();
    setError(null);
    setFitResult(null);
    setReview(null); setRejected([]); setXrdInfo(null);
    setFitError(null);
    setFitting(false);
    if (!activeId) {
      setPeakOverlay(null);
      return;
    }
    setBusy(true);
    void (async () => {
      try {
        // #38 deferred edge: auto-find must never run on the small preview —
        // resolve the active dataset's full data first (no-op if it isn't
        // pending).
        const ds = await useApp.getState().resolveDataset(activeId);
        if (cancelled || !ds) return;
        // Read through `getState` on purpose — as a DEPENDENCY it would re-arm this
        // effect on the publish below and re-run the search after every fit.
        // Review round 2: restore it ONLY while it still describes this data
        // (lib/peakTable.ts's INVALIDATION header) — rehydrating a fit of data
        // the user has since corrected, re-imported or typed over is what made
        // this effect RE-PRESENT a stale fit after every edit. Compared against
        // the RESOLVED `ds`, never a still-pending preview (not staleness).
        const saved = useApp.getState().datasets.find((d) => d.id === activeId)?.peakTable;
        const liveSelection = selectionItemForTool("peaks", ds.id);
        const inputs = peakInputs(ds, xKey, yKeys, seriesOrder, liveSelection);
        if (saved && peakTableMatchesData(saved, ds) && peakTableMatchesInputs(saved, inputs, liveSelection)) {
          setFitResult(peakTableToFitResult(saved));
          // A restored table's own settings are unknown: it is current for the
          // settings first shown beside it, and a later change marks it.
          setFitFind((k) => k ?? findExtras);
        }
        const { x, y, fullX, gapCount, sourceCount } = inputs;
        const refusal = refusalFor(ds.data.metadata);
        if (refusal) throw new Error(refusal);
        if (x.length === 0) throw new Error(inputs.refusal ?? "no finite X/Y pairs are available to analyze");
        if (gapCount > 0) {
          toast(`${gapCount} of ${sourceCount} rows are gaps; they were excluded from peak analysis.`);
        }
        const plan = planFind(ds.data.metadata, JSON.parse(findExtras) as Partial<PeakFindParams>, { doublet: ka2On, anode, search: xrdSearch });
        const findBody = { x, y, ...plan.extras };
        // x/y by dataset handle when the server holds it (lib/fitSource, P8). The lean
        // background stays off: curation and the saved table read it synchronously.
        const source = inputs.yKeyUsed === null || !inputs.rows ? undefined : { data: ds.data, xKey: inputs.xKeyUsed, yKey: inputs.yKeyUsed };
        const res = await postBySource<Partial<Pick<Awaited<ReturnType<typeof findXrdPeaks>>, "rejected" | "source" | "ka2">> & Awaited<ReturnType<typeof findPeaks>>>(
          plan.path, findBody, source, source && inputs.rows ? inputs.rows() : [],
          () => (plan.path === "/api/peaks/find" ? findPeaks(findBody) : findXrdPeaks(findBody as FindXrdBody)));
        if (cancelled) return;
        setRejected(res.rejected ?? []);
        setXrdInfo(res.source ? { source: res.source, ka2: res.ka2 ?? null } : null);
        setFoundPeaks(res.peaks, { x, y, fullX, background: res.background, binding: peakBinding(inputs) });
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : "peak find failed");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId, activeData, rowExclusions, rowFilter, activeRoles, clearDetectedPeaks, setPeakOverlay, setFoundPeaks, xKey, yKeys, seriesOrder, selected, findExtras, findSeq, ka2On, anode, xrdSearch]);

  // Draw fitted peak tops (height above the local background) as the overlay,
  // on the FULL plotted x so markers align with the full-length plot x.
  const overlayFitted = useCallback(
    (ds: Dataset, fitted: FittedPeak[], used: Pick<PeakInputs, "fullX" | "xKeyUsed" | "yKeyUsed" | "fallback">) => {
      setPeakOverlay({
        datasetId: ds.id,
        binding: peakBinding(used),
        y: peakOverlayArray(used.fullX, fitted.map((p) => ({ center: p.center, height: p.height + p.bg }))),
      });
    },
    [setPeakOverlay],
  );

  const fitTogether = useCallback(
    async (opts: PeakFitOptions) => {
      if (!active || peaks.length === 0) {
        setFitError("Find peaks before fitting.");
        return;
      }
      const go = confirmPeaksRefit(active.id, peaks.length); // a model fit's errors: ask first
      if (go !== true && !(await go)) return;
      const run = ++fitRunRef.current;
      const findKey = findExtras;
      const stale = () => run !== fitRunRef.current;
      setFitting(true);
      setFitError(null);
      try {
        // #38 deferred edge: resolve the active dataset's full data before
        // fitting (a no-op if it isn't pending).
        const ds = await useApp.getState().resolveDataset(active.id);
        if (!ds || stale()) return;
        const st = useApp.getState();
        const item = selectionItemForTool("peaks", ds.id);
        const inputs = peakInputs(ds, item?.xKey ?? st.xKey, item?.yKeys ?? st.yKeys, st.seriesOrder, item);
        if (inputs.refusal) throw new Error(inputs.refusal);
        const { x, y, fullX, xKeyUsed, yKeyUsed, fallback, rows } = inputs;
        const ka = fitLines(xrdInfo, ds.data.metadata, ka2On);
        const multiBody = multiFitBody(x, y, peaks, opts, ka, ds.data, yKeyUsed, usePeakWeightPref.getState().on, usePeakBgPref.getState().auto);
        // x/y by dataset handle when the server holds the dataset (lib/fitSource).
        const multiSource = yKeyUsed === null || !rows ? undefined : { data: ds.data, xKey: xKeyUsed, yKey: yKeyUsed };
        const res = await postBySource<Awaited<ReturnType<typeof fitMultiPeak>>>(
          "/api/peaks/fit-multi", multiBody, multiSource, multiSource && rows ? rows() : [], () => fitMultiPeak(multiBody));
        if (stale()) return;
        setFitResult(res);
        setReview(togetherReview(res, peaks, ka));
        setFitFind(findKey);
        // P2.1: the fit becomes this dataset's durable peak table (survives a panel close, a switch, a `.dwk` reopen).
        publishFitResult(ds.id, res, "simultaneous", {
          ...opts, xKey: xKeyUsed, yKey: yKeyUsed, ...inputs.record, ka2: ka,
        });
        overlayFitted(ds, res.peaks, { fullX, xKeyUsed, yKeyUsed, fallback });
        showTogetherCurve(ds, res, { x, fullX, xKeyUsed, yKeyUsed, fallback }, ka); // the doublet the fit used
      } catch (e: unknown) {
        if (!stale()) setFitError(e instanceof Error ? e.message : "simultaneous fit failed");
      } finally {
        if (!stale()) setFitting(false);
      }
    },
    [active, peaks, overlayFitted, findExtras, ka2On, xrdInfo],
  );

  const fitEach = useCallback(
    async (opts: PeakFitOptions) => {
      if (!active || peaks.length === 0) {
        setFitError("Find peaks before fitting.");
        return;
      }
      const go = confirmPeaksRefit(active.id, peaks.length); // a model fit's errors: ask first
      if (go !== true && !(await go)) return;
      const run = ++fitRunRef.current;
      const findKey = findExtras;
      const stale = () => run !== fitRunRef.current;
      setFitting(true);
      setFitError(null);
      const total = peaks.length;
      const label = (i: number) => `Fitting peak ${i + 1}/${total}…`;
      let cancelled = false;
      const opId = beginOp(label(0), () => {
        cancelled = true;
      });
      try {
        // #38 deferred edge: resolve the active dataset's full data before
        // fitting (a no-op if it isn't pending).
        const ds = await useApp.getState().resolveDataset(active.id);
        if (!ds || stale()) return;
        const st = useApp.getState();
        const item = selectionItemForTool("peaks", ds.id);
        const inputs = peakInputs(ds, item?.xKey ?? st.xKey, item?.yKeys ?? st.yKeys, st.seriesOrder, item);
        if (inputs.refusal) throw new Error(inputs.refusal);
        const { x, y, fullX, xKeyUsed, yKeyUsed, fallback, rows } = inputs;
        // x/y by dataset handle when the server holds it (lib/fitSource, P4 phase 3).
        const source = yKeyUsed === null || !rows ? undefined : { data: ds.data, xKey: xKeyUsed, yKey: yKeyUsed };
        const fitRows = source && rows ? rows() : [];
        const run = await runFitEach({
          peaks, model: opts.model, x, y, source, fitRows, ka: fitLines(xrdInfo, ds.data.metadata, ka2On),
          next: (i) => {
            if (cancelled || stale()) return false;
            updateOp(opId, label(i));
            return true;
          },
        });
        const { fitted } = run;
        if (stale()) return;
        const result: MultiFitResult = {
          peaks: fitted, bgCoeffs: [], R2: null, rmse: null,
          nPeaks: fitted.length, model: opts.model,
        };
        setFitResult(result);
        setReview({ fingerprint: fitFingerprint(fitted), ...run.review });
        setFitFind(findKey);
        // P2.1, same as fitTogether — but only when something was fit: a cancel with zero peaks must not replace a good saved table.
        if (fitted.length > 0) publishFitResult(ds.id, result, "independent", {
          ...opts, xKey: xKeyUsed, yKey: yKeyUsed, ...inputs.record, ka2: run.ka,
        });
        if (fitted.length > 0) overlayFitted(ds, fitted, { fullX, xKeyUsed, yKeyUsed, fallback });
        // A deliberate cancel with zero completed peaks isn't a failure to report.
        if (fitted.length === 0 && !cancelled) {
          setFitError(`No peaks could be fit individually: ${run.review.skipped.map((k) => `${fmtNum(k.center)} (${k.reason})`).join("; ")}.`);
        }
      } catch (e: unknown) {
        if (!stale()) setFitError(e instanceof Error ? e.message : "per-peak fit failed");
      } finally {
        endOp(opId);
        if (!stale()) setFitting(false);
      }
    },
    [active, peaks, overlayFitted, findExtras, ka2On, xrdInfo],
  );

  const labelPeaks = useCallback(async (selectedIndices?: ReadonlySet<number>) => {
    if (!active) return;
    // L5: refuse up front if another history batch (e.g. an in-flight
    // "import as a new version") is already running — see
    // `rejectIfHistoryBatchRunning`'s doc for why this is reachable and why
    // it's a cooperative pre-flight check, not a hard lock.
    if (rejectIfHistoryBatchRunning(useApp.getState().historySuppressed)) return;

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
    const chosen = selectedIndices && selectedIndices.size > 0
      ? indexed.filter(({ i }) => selectedIndices.has(i))
      : indexed;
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
    const seqBefore = useApp.getState().history.at(-1)?.seq;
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
      const ds = await useApp.getState().resolveDataset(active.id);
      // M4 review finding: this used to be a bare silent return — unlike
      // every other failure path in this action (the L3 try/catch below,
      // the empty-source/blank-template guards), a dataset that stops
      // resolving while the dialog was open flipped the button back from
      // "Labeling…" with zero feedback. Toast, same as the rest.
      if (!ds) {
        toast("Could not load the dataset to label — try again.", "danger");
        return;
      }
      const st = useApp.getState();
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
      const yRange = limOr(st.yLim, finiteRange(y, yNeedsPositive));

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
        point: { x: p.center, y: p.height + p.bg },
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
      const placements = placeLabels(points, labels, xRange, yRange, st.yScale);

      // RULING 1/2/3: ordinary annotations via addAnnotation +
      // updateAnnotation (never a new decoration model), one shared groupId
      // for the run, the whole batch folded into ONE undo entry via
      // withHistoryBatch.
      const groupId = nextLabelGroupId();
      total = kept.length;
      historyLabel = `label ${kept.length} peak${kept.length === 1 ? "" : "s"}`;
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
      if (rejectIfHistoryBatchRunning(useApp.getState().historySuppressed)) return;
      await useApp.getState().withHistoryBatch(historyLabel, async (token) => {
        const store = useApp.getState();
        for (let i = 0; i < kept.length; i++) {
          const pos = placements[i] ?? points[i];
          const id = store.addAnnotation(pos.x, pos.y, labels[i], token);
          landed++;
          store.updateAnnotation(id, { groupId }, token);
        }
      });
    } catch (e: unknown) {
      // withHistoryBatch's `finally` has already recorded the batch entry (if
      // any label landed) by the time the rejection reaches here, so whether
      // Undo covers the partial run is read off the history, never assumed.
      const top = useApp.getState().history.at(-1);
      const undoable = top !== undefined && top.seq !== seqBefore && top.label === historyLabel;
      toast(labelFailureMessage(e, landed, total, undoable), "danger");
    }
  }, [active, peaks, fitResult]);

  const toggleExcluded = useCallback(
    (peakId: string, excluded: boolean) => {
      if (activeId) setPeakExcluded(activeId, peakId, excluded);
    },
    [activeId],
  );

  const { editFittedPeak, removeFittedPeaks } = usePeakManualEdits({
    activeId,
    selection: selected ?? undefined,
    setFitResult,
    setPeakOverlay,
    overlayFitted,
  });

  return {
    active, peaks, rejected, xrdInfo, busy, error, fitResult, review: review?.fingerprint === fitFingerprint(fitResult?.peaks) ? review : null,
    peakTable: activeTable, toggleExcluded, editFittedPeak, removeFittedPeaks,
    addDetectedPeakAt, removeDetectedPeaks,
    fitting, fitError, fitOutOfDate, fitTogether, fitEach, labelPeaks,
  };
}
