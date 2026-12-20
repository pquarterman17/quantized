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
import { directionField, resolvePeakDirection, splitPoint, type DirectionChoice } from "../../../lib/peakDirection";
import { usePeakLabels } from "./usePeakLabels";
import { peakTableMatchesData, peakTableToFitResult } from "../../../lib/peakTableFit";
import { peakOverlayArray } from "../../../lib/plotdataExtras";
import { rowStateIdentity } from "../../../lib/rowstate";
import type { Dataset, MultiFitResult } from "../../../lib/types";
import type { KaLines } from "../../../lib/xrdWavelength";
import { peakBinding, peakInputs, peakTableMatchesInputs, type PeakInputs } from "./peakInputs";
import { fittedMarkers, showTogetherCurve } from "./peakFitCurve";
import { runFitEach } from "./peakFitEach";
import { planFind } from "./peakXrd";
import { fitLines, refusalFor, stickNote, widenedNote } from "./peakSource";
import { usePeakKa2Pref } from "../../../store/peakKa2Pref";
import { usePeakXrdSearch } from "../../../store/peakXrdSearch";
import { usePeakWeightPref } from "../../../store/peakWeightPref";
import { usePeakBgPref } from "../../../store/peakBgPref";
import { multiFitBody, togetherReview } from "./peakFitTogetherReview";
import { fitFingerprint, type PeakReview } from "../../../lib/peakFitReview";
import { fmtNum } from "../../../lib/format";
import { usePeakManualEdits } from "./usePeakManualEdits";
import { findOverrides, type PeakFindParams } from "./peakFindParams";
import { useDetectedPeakCuration } from "./useDetectedPeakCuration";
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
  const [emptyNote, setEmptyNote] = useState<string | null>(null); // why a find listed nothing, when the data say so
  const [xrdInfo, setXrdInfo] = useState<XrdSourceInfo | null>(null); // the source lines the XRD search used
  const [direction, setDirection] = useState<DirectionChoice | null>(null); // which way the search looked, and why
  const point = find?.params.point ?? "auto";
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
    setReview(null); setRejected([]); setEmptyNote(null); setXrdInfo(null); setDirection(null);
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
        const choice = resolvePeakDirection(point, ds.data, inputs.yKeyUsed); // per dataset, from its own Y column
        const plan = planFind(ds.data.metadata, splitPoint(JSON.parse(findExtras) as Partial<PeakFindParams>).rest, { doublet: ka2On, anode, search: xrdSearch }, choice.direction);
        const findBody = { x, y, ...plan.extras };
        // x/y by dataset handle when the server holds it (lib/fitSource, P8). The lean
        // background stays off: curation and the saved table read it synchronously.
        const source = inputs.yKeyUsed === null || !inputs.rows ? undefined : { data: ds.data, xKey: inputs.xKeyUsed, yKey: inputs.yKeyUsed };
        const res = await postBySource<Partial<Pick<Awaited<ReturnType<typeof findXrdPeaks>>, "rejected" | "source" | "ka2">> & Awaited<ReturnType<typeof findPeaks>>>(
          plan.path, findBody, source, source && inputs.rows ? inputs.rows() : [],
          () => (plan.path === "/api/peaks/find" ? findPeaks(findBody) : findXrdPeaks(findBody as FindXrdBody)));
        if (cancelled) return;
        setRejected(res.rejected ?? []);
        if (res.widenedWidth) toast(widenedNote(res.widenedWidth.from, res.widenedWidth.to));
        setEmptyNote(res.peaks.length === 0 ? stickNote(ds.data.metadata, x, y) : null);
        setXrdInfo(res.source ? { source: res.source, ka2: res.ka2 ?? null } : null);
        setDirection(choice);
        setFoundPeaks(res.peaks, { x, y, fullX, background: res.background, binding: peakBinding(inputs), direction: choice.direction });
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : "peak find failed");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId, activeData, rowExclusions, rowFilter, activeRoles, clearDetectedPeaks, setPeakOverlay, setFoundPeaks, xKey, yKeys, seriesOrder, selected, findExtras, findSeq, point, ka2On, anode, xrdSearch]);

  // Draw the fitted peak tops (peakFitCurve.fittedMarkers: on the joint curve) as the
  // overlay, on the FULL plotted x so markers align with the full-length plot x.
  const overlayFitted = useCallback(
    (ds: Dataset, res: MultiFitResult, used: Pick<PeakInputs, "fullX" | "xKeyUsed" | "yKeyUsed" | "fallback">, lines: KaLines | null = null) => {
      setPeakOverlay({
        datasetId: ds.id,
        binding: peakBinding(used),
        y: peakOverlayArray(used.fullX, fittedMarkers(res, used.fullX, lines)),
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
        const dir = resolvePeakDirection(point, ds.data, yKeyUsed).direction; // the direction the peaks were found in
        const multiBody = { ...multiFitBody(x, y, peaks, opts, ka, ds.data, yKeyUsed, usePeakWeightPref.getState().on, usePeakBgPref.getState().auto), ...directionField(dir) };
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
          ...opts, xKey: xKeyUsed, yKey: yKeyUsed, ...inputs.record, ka2: ka, direction: dir,
        });
        overlayFitted(ds, res, { fullX, xKeyUsed, yKeyUsed, fallback }, ka);
        showTogetherCurve(ds, res, { x, fullX, xKeyUsed, yKeyUsed, fallback }, ka); // the doublet the fit used
      } catch (e: unknown) {
        if (!stale()) setFitError(e instanceof Error ? e.message : "simultaneous fit failed");
      } finally {
        if (!stale()) setFitting(false);
      }
    },
    [active, peaks, overlayFitted, findExtras, point, ka2On, xrdInfo],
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
        const dir = resolvePeakDirection(point, ds.data, yKeyUsed).direction;
        const run = await runFitEach({
          peaks, model: opts.model, x, y, source, fitRows, direction: dir, ka: fitLines(xrdInfo, ds.data.metadata, ka2On),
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
          ...opts, xKey: xKeyUsed, yKey: yKeyUsed, ...inputs.record, ka2: run.ka, direction: dir,
        });
        if (fitted.length > 0) overlayFitted(ds, result, { fullX, xKeyUsed, yKeyUsed, fallback });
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
    [active, peaks, overlayFitted, findExtras, point, ka2On, xrdInfo],
  );

  const labelPeaks = usePeakLabels(active, peaks, fitResult, useApp.getState);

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
    active, peaks, rejected, emptyNote, xrdInfo, direction, busy, error, fitResult, review: review?.fingerprint === fitFingerprint(fitResult?.peaks) ? review : null,
    peakTable: activeTable, toggleExcluded, editFittedPeak, removeFittedPeaks,
    addDetectedPeakAt, removeDetectedPeaks,
    fitting, fitError, fitOutOfDate, fitTogether, fitEach, labelPeaks,
  };
}
