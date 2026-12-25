// Curve Fit — Global fit state hook (the lazy "Global fit" mode). Picks the
// series (globalFitData: channels of the active dataset, or datasets matched by
// column label), holds the parameter table with a per-parameter "shared" flag,
// and runs POST /api/fitting/global/job (calc.global_curve_fit, MATLAB
// fitting.globalCurveFit) on the poll-model job runner with Cancel in the
// StatusBar. Each member's fitted curve goes to the store's ordinary fit
// overlay whenever that member's dataset is the one on the plot, so every
// dataset shows its own curve on its own plot.
//
// Fits run over the analysis rows (exclusions/filters applied, gap rows dropped),
// each series weighted by its own bound Y uncertainty (./globalWeighting). An untouched start column is not sent: the route auto-guesses
// per dataset, which suits per-dataset amplitudes far better than one shared
// start. Bounds are always sent — the table shows what the fit will use.
//
// Out of date (lane WB4): a global fit stays a button on the poll-model job, so
// it keeps its own run and stamps the result with the key it was LAUNCHED with
// (workbench/useRunStamp): source, picks, shared ticks, start / bound table,
// model, X channel and the picked datasets' row / data identity. A result whose
// key has moved on is `stale`: still listed, marked, but not drawn on the plot,
// not reported, not exported and its "Show" is off, until a refit.
//
// Durable save: "→ Report" lands a per-dataset table in the Library (the
// report path every workshop uses). Nothing is written to `Dataset.fitSpec`:
// the recalc graph refits a spec on its own, which would silently replace a
// shared-parameter result with an independent fit.

import { fitResolution, sansQRefusal } from "../../../lib/fitResolution";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import {
  compareDatasetsJob,
  globalFitJob,
  type DatasetCompareResult,
  type GlobalFitRequest,
  type GlobalFitResult,
} from "../../../lib/api/globalFit";
import { reportEmit } from "../../../lib/api/report";
import { boundsForWire, parseFitParams, rowsForModel, rowsFromModel, type FitParamRow } from "../../../lib/fitParams";
import { fmtNum } from "../../../lib/format";
import { cancelJob, JobCancelledError, pollJob } from "../../../lib/jobs";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import { effectiveChannels } from "../../../lib/plotdata";
import { fitChannelOf } from "../../../lib/fitselection";
import { fitRangeRefusal, type FitRangeInput } from "../../../lib/analysisRangeRule";
import { useAnalysisSelection, toolSelectionOf } from "../../../store/analysisSelection";
import { analysisData } from "../../../lib/rowstate";
import type { FitModel, FitOverlay } from "../../../lib/types";
import { addReportWithProvenance } from "../../../store/addReportWithProvenance";
import { trackJob } from "../../../store/pendingOpActions";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { datasetInputsToken } from "../workbench/inputsKey";
import { afterCommit } from "../workbench/afterCommit";
import { Refusal, type Failure, failureOf } from "../workbench/refusal";
import { useRunStamp } from "../workbench/useRunStamp";
import {
  channelMembers,
  datasetMembers,
  memberData,
  memberKey,
  sharedRowWindow,
  memberOverlay,
  reportRecords,
  shareConstraints,
  type GlobalMember,
  type GlobalSource,
} from "./globalFitData";
import { denseGlobalOverlays } from "./globalDense";
import { globalFitRecordInputs } from "./globalFitRecord";
import { takeBackOverlay } from "./fitOverlayOwnership";
import { useExtendedGlobalOverlays } from "./useExtendedGlobalOverlays";
import { planGlobalWeighting } from "./globalWeighting";
import { useGlobalWeighting, type GlobalWeightingState } from "./useGlobalWeighting";
import { collapsedRangeRefusal, holdWire } from "./globalHold";
import { isMultiModel, memberSpec, modelOfMember, unionModel } from "./globalMemberModels";
import { wholeSheetRowsRefusal } from "../../../lib/curveRowsGate";

/** The model to fit: a registry model, or a saved equation (`equation` set). */
export type GlobalModel = Pick<FitModel, "name" | "paramNames" | "p0" | "lb" | "ub" | "hold"> & { equation?: string };

export interface GlobalFitRun {
  fit: GlobalFitResult;
  members: GlobalMember[];
  /** Each member's fitted curve, bound to the Y/X it was fitted on. */
  overlays: FitOverlay[];
  /** How this fit was weighted (the line the panel shows with it). */
  weighting: string;
}

export interface GlobalFitState {
  source: GlobalSource;
  setSource: (s: GlobalSource) => void;
  candidates: GlobalMember[];
  /** Datasets without the plotted X/Y columns (datasets source only). */
  missing: string[];
  picked: string[];
  togglePick: (key: string) => void;
  rows: FitParamRow[];
  setRow: (i: number, patch: Partial<FitParamRow>) => void;
  /** Per picked series, the registry model it is fitted with (key: memberKey); absent = the main model. */
  memberModels: Record<string, string>;
  setMemberModel: (key: string, name: string) => void;
  /** Some series use another model than the main one: the table lists every model's parameters. */
  multi: boolean;
  /** The ONE X range every series shares (the Fit range section's), or null = all data. */
  sharedX: { lo: number; hi: number } | null;
  /** The shared row window instead (positions, "rows 11 to 40" of each series' own worksheet), or null. Never both with `sharedX`. */
  sharedRows: { from: number; to: number } | null;
  /** A series' own range (X values or worksheet rows) that replaces the shared one; key: memberKey. */
  overrides: Record<string, FitRangeInput>;
  setOverride: (key: string, range: FitRangeInput | null) => void;
  shared: boolean[];
  setShared: (i: number, v: boolean) => void;
  busy: boolean;
  /** The running job's last message ("Nelder-Mead iteration n"); null when idle. */
  progress: string | null;
  /** The job's reported fraction (0..1); null until it reports one. */
  progressFraction: number | null;
  error: string | null;
  /** `error` is a refusal (the picks, table or data cannot be fitted), not a failed job. */
  refusal: boolean;
  run: (mode?: "fit" | "compare") => Promise<void>;
  /** The last dataset comparison (Origin "Compare Datasets"); null until run. */
  comparison: DatasetCompareResult | null;
  cancel: () => Promise<void>;
  result: GlobalFitRun | null;
  /** `result` was fitted under picks, ticks, table, model or data that have since changed. */
  stale: boolean;
  /** Member whose curve is on the plot (null: none of them is plotted). */
  shownIndex: number | null;
  show: (i: number) => void;
  /** The Weighting choice (default: each series' bound Y uncertainty) and the line for the current picks. */
  weighting: GlobalWeightingState;
  reporting: boolean;
  toReport: () => Promise<void>;
}

export function useGlobalFit(baseModel: GlobalModel | null, catalog: readonly FitModel[] = []): GlobalFitState {
  const active = useActiveDataset();
  const datasets = useApp((s) => s.datasets);
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const selectedIds = useApp((s) => s.selectedIds);
  const setFitOverlay = useApp((s) => s.setFitOverlay);
  const resolveDataset = useApp((s) => s.resolveDataset);
  const setActive = useApp((s) => s.setActive);
  const [source, setSourceState] = useState<GlobalSource>("channels");
  const [picked, setPicked] = useState<string[] | null>(null);
  const [rows, setRows] = useState<FitParamRow[]>(() => rowsFromModel(baseModel as FitModel | undefined));
  const [overrides, setOverrides] = useState<Record<string, FitRangeInput>>({});
  // The shared range is the Curve Fit selection's range on the active worksheet: an X range, or a row window by position
  // ("rows 11 to 40" of EACH series' worksheet; the series of one worksheet's channels share its rows). A named range is a
  // block of one worksheet and is refused for the others; a series' own override replaces it.
  const sharedItem = useAnalysisSelection((s) => toolSelectionOf(s, "curvefit")?.items.find((i) => i.datasetId === active?.id) ?? null);
  const sharedX = sharedItem?.range ?? null;
  const sharedRows = sharedItem?.rowRange ?? null;
  const [memberModels, setMemberModels] = useState<Record<string, string>>({});
  const prevModel = useRef<{ base: string; model: GlobalModel | null } | null>(null);
  const [shared, setSharedFlags] = useState<boolean[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [progressFraction, setProgressFraction] = useState<number | null>(null);
  // The failure carries its kind (a typed `Refusal`), not a text to compare.
  const [failure, setFailure] = useState<Failure | null>(null);
  const error = failure?.message ?? null;
  const [result, setResult] = useState<GlobalFitRun | null>(null);
  const [comparison, setComparison] = useState<DatasetCompareResult | null>(null);
  const [shown, setShown] = useState<number | null>(null);
  const [reporting, setReporting] = useState(false);
  const jobRef = useRef<string | null>(null);
  const ownOverlay = useRef<FitOverlay | null>(null);

  const primaryY = useMemo(() => {
    const channel = active ? fitChannelOf(active, xKey, yKeys, seriesOrder) : null;
    return channel && !channel.refusal ? channel.yKey ?? null : null;
  }, [active, xKey, yKeys, seriesOrder]);
  const { candidates, missing } = useMemo(() => {
    if (!active) return { candidates: [], missing: [] };
    if (source === "channels") return { candidates: channelMembers(active, xKey), missing: [] };
    if (primaryY == null) return { candidates: [], missing: [] };
    const r = datasetMembers(datasets, active, xKey, primaryY);
    return { candidates: r.members, missing: r.missing };
  }, [active, datasets, source, xKey, primaryY]);

  // Default pick: the plotted channels, or the Library selection.
  const defaultPick = useMemo(() => {
    if (!active) return [];
    if (source === "channels") {
      const data = analysisData(active);
      const plotted = data ? effectiveChannels(data, yKeys, xKey, active.channelRoles, seriesOrder) : [];
      return candidates.filter((m) => plotted.includes(m.yKey)).map(memberKey);
    }
    return candidates.filter((m) => selectedIds.includes(m.datasetId)).map(memberKey);
  }, [active, candidates, source, xKey, yKeys, seriesOrder, selectedIds]);
  const pickedKeys = picked ?? defaultPick;

  // The model each picked series is fitted with. When any series takes another
  // model than the main one, the table is the UNION of their parameters.
  const pickKey = pickedKeys.join(",");
  const pickedMembers = useMemo(() => {
    const keys = new Set(pickKey.split(","));
    return candidates.filter((m) => keys.has(memberKey(m)));
  }, [candidates, pickKey]);
  const modelList = useMemo(
    () => (baseModel ? pickedMembers.map((m) => modelOfMember(memberModels[memberKey(m)], baseModel, catalog)) : []),
    [baseModel, pickedMembers, memberModels, catalog],
  );
  const multi = isMultiModel(modelList);
  const weighting = useGlobalWeighting(pickedKeys, pickedMembers);
  const model = useMemo(() => (baseModel && multi ? unionModel(modelList) : baseModel), [baseModel, multi, modelList]);
  const assignKey = pickedKeys.map((k) => memberModels[k] ?? "").join(","); // the picks, not the candidates: "Show" can move the active dataset

  // A new MAIN model re-seeds the table, forgets the flags (names changed) and
  // drops the previous model's result and curve. A change of a series' own model
  // keeps the edits and ticks of the parameters that survive by name.
  const modelKey = model ? `${model.name}|${model.equation ?? ""}|${model.paramNames.join(",")}` : "";
  const reseed = useEffectEvent(() => {
    const baseKey = baseModel ? `${baseModel.name}|${baseModel.equation ?? ""}` : "";
    const before = prevModel.current;
    prevModel.current = { base: baseKey, model };
    if (before?.model && model && before.base === baseKey) {
      const was = before.model;
      setRows((r) => rowsForModel(model as FitModel, r, was as FitModel));
      setSharedFlags((f) => model.paramNames.map((n) => f[was.paramNames.indexOf(n)] ?? false));
    } else {
      setRows(rowsFromModel(model as FitModel | undefined));
      setSharedFlags([]);
    }
    setResult(null);
    setComparison(null);
    takeBackOverlay(ownOverlay.current);
  });
  useEffect(() => reseed(), [modelKey]);

  // A verdict describes the picks, ticks and start/bound table it was run with:
  // changing any of them (or the source) drops it rather than leaving it up; a
  // fit result is marked out of date by the same key. Beyond the form it depends on the model, the X channel and the
  // picked datasets' row / data identity (an edit to a member's rows or data).
  const pickedIds = [...new Set(pickedKeys.map((k) => k.split(":")[0]!))];
  const dataKey = pickedIds.map((id) => datasetInputsToken(datasets.find((d) => d.id === id))).join("|");
  // The ticks normalized to the model's parameters (an untouched [] is all-off),
  // and the X channel only where it defines the members: with datasets, "Show"
  // activates another dataset, which must not count as an edit.
  const ticks = model ? model.paramNames.map((_, j) => (shared[j] ? 1 : 0)).join("") : "";
  const freshKey = `${source}|${pickedKeys.join(",")}|${ticks}|${JSON.stringify(rows)}|${modelKey}|${assignKey}|${source === "channels" ? xKey : ""}|${dataKey}|${JSON.stringify([sharedX, sharedRows, overrides])}|${weighting.key}`;
  const stamp = useRunStamp(freshKey);
  const stale = result !== null && stamp.stale;
  useEffect(() => setComparison(null), [freshKey]);

  // The member on the plot: the chosen one while its dataset is active, else
  // the active dataset's first member.
  const activeId = active?.id ?? null;
  const shownIndex = useMemo(() => {
    if (!result) return null;
    if (shown != null && result.members[shown]?.datasetId === activeId) return shown;
    const i = result.members.findIndex((m) => m.datasetId === activeId);
    return i < 0 ? null : i;
  }, [result, shown, activeId]);

  // "Extend the curve across all the data" (the Fit range section): see ./useExtendedGlobalOverlays.
  const extended = useExtendedGlobalOverlays(result, stale, modelList, datasets);

  useEffect(() => {
    // An out-of-date fit's curve is not drawn (and one already drawn is taken back).
    if (stale) takeBackOverlay(ownOverlay.current);
    if (!result || stale || shownIndex == null) return;
    const ov = (extended?.of === result ? extended.overlays : result.overlays)[shownIndex]!;
    ownOverlay.current = ov;
    setFitOverlay(ov);
  }, [result, stale, shownIndex, setFitOverlay, extended]);

  // On unmount, take back only OUR overlay.
  useEffect(() => () => takeBackOverlay(ownOverlay.current), []);

  async function run(mode: "fit" | "compare" = "fit"): Promise<void> {
    if (!model || busy) return;
    setFailure(null);
    const refuse = (message: string) => setFailure({ message, refusal: true });
    const members = candidates.filter((m) => pickedKeys.includes(memberKey(m)));
    // Freeze the pick: "Show" activates a dataset, which collapses the Library
    // selection a default pick would otherwise follow.
    setPicked(pickedKeys);
    if (members.length < 2) {
      refuse("Pick at least two series to fit together.");
      return;
    }
    const parsed = parseFitParams(rows, model as FitModel);
    const bad = parsed.error ?? collapsedRangeRefusal(rows);
    if (bad) {
      refuse(bad);
      return;
    }
    setBusy(true);
    setProgress("queued");
    setProgressFraction(null);
    const op = trackJob(mode === "compare" ? "Compare datasets" : "Global fit");
    try {
      const data: { ds: NonNullable<Awaited<ReturnType<typeof resolveDataset>>>; d: NonNullable<ReturnType<typeof memberData>> }[] = [];
      const free = model.paramNames.length - parsed.fixed.filter(Boolean).length;
      const hadPending = members.some((m) => datasets.find((d) => d.id === m.datasetId)?.pending);
      for (const m of members) {
        const ds = await resolveDataset(m.datasetId);
        const own = overrides[memberKey(m)];
        const use: FitRangeInput = own ?? { range: sharedX, rowRange: sharedRowWindow(sharedRows, ds?.id === active?.id) };
        const badRange = ds ? fitRangeRefusal(use, ds.data.time.length) : null;
        if (badRange) throw new Refusal(`${m.label}: ${badRange}`);
        const limited = ds ? wholeSheetRowsRefusal(ds.id, m.yKey, ds.data.time.length) : null; // the plot's own limited curve (lib/curveRows.ts)
        if (limited) throw new Refusal(`${m.label}: ${limited}`);
        const d = ds ? memberData(ds, m, use) : null;
        if (!ds || !d || d.x.length === 0) throw new Refusal(`${m.label} has no finite X/Y pairs to fit`);
        const badQ = sansQRefusal(ds, modelList[data.length]?.name ?? model.name, d.xKey); // data.length: this member's place
        if (badQ) throw new Refusal(`${m.label}: ${badQ}`);
        const tooFew = fitRangeRefusal(use, ds.data.time.length, { points: d.x.length, free });
        if (tooFew) throw new Refusal(`${m.label}: ${tooFew}`);
        data.push({ ds, d });
      }
      // A lazy book that just arrived moved the key: let that commit land first,
      // then take the key this run is asked with (not what it ends up under).
      if (hadPending) await afterCommit();
      const launchKey = stamp.launchKey();
      const plan = planGlobalWeighting(weighting.choice, weighting.scaleErrors, data.map(({ ds, d }, i) => ({
        label: members[i]!.label, ds, yKey: members[i]!.yKey, errKey: weighting.errKeyOf(members[i]!),
        keep: d.pairs.keep.map((j) => d.analysisRows?.[j] ?? j),
      })));
      const base = rowsFromModel(model as FitModel);
      const edited = rows.map((r, i) => r.start !== base[i]?.start);
      const startsEdited = edited.some(Boolean);
      const req: GlobalFitRequest = {
        ...(multi
          ? { dataset_models: modelList.map((m) => memberSpec(m, model, parsed, edited, startsEdited)) }
          : model.equation ? { equation: model.equation } : { model: model.name }),
        datasets: data.map(({ ds, d }, i) => ({
          x: d.x, y: d.y, ...(plan.dy ? { dy: plan.dy[i] } : {}),
          // A small-angle model: each series smeared by its own worksheet's bound X uncertainty (lib/fitResolution).
          ...(!multi && !model.equation ? fitResolution(ds, (model as FitModel).category, d.pairs.keep.map((j) => d.analysisRows?.[j] ?? j)) ?? {} : {}),
        })),
        ...(plan.dy && !weighting.scaleErrors ? { scale_errors: false } : {}),
        // Compare tests the ticked parameters; none ticked tests them all.
        constraints: shareConstraints(
          model.paramNames,
          mode === "compare" && !shared.some(Boolean) ? model.paramNames.map(() => true) : shared,
          members.length,
        ),
        ...(multi ? {} : holdWire(rows, parsed, edited, model.hold)),
        ...(multi ? {} : { lower: boundsForWire(parsed.lower), upper: boundsForWire(parsed.upper) }),
      };
      const { job_id } = await (mode === "compare" ? compareDatasetsJob(req) : globalFitJob(req));
      jobRef.current = job_id;
      op.cancellable(() => void cancel());
      const onProgress = (f: number, msg?: string) => {
        setProgress(msg || null);
        setProgressFraction(f);
        op.progress(f, msg);
      };
      if (mode === "compare") {
        setComparison(await pollJob<DatasetCompareResult>(job_id, onProgress));
        return;
      }
      const fit = await pollJob<GlobalFitResult>(job_id, onProgress);
      const plain = data.map(({ ds, d }, i): FitOverlay => ({
        datasetId: ds.id,
        binding: { yKey: members[i]!.yKey, xKey: d.xKey },
        y: memberOverlay(ds, d.pairs, fit.yFit[i] ?? [], d.sourceRows),
        curveFit: true,
      }));
      const overlays = await denseGlobalOverlays(plain, data.map(({ ds }) => ds.data), modelList, fit); // smooth curves (lib/fitDense.ts)
      // Durable: each member's parameters and the recipe that redraws its curve smooth after a save and reopen.
      const records = globalFitRecordInputs(plain, data.map(({ ds }) => ds), modelList, fit);
      if (records.length) void runLazy("Saving the fit record", () => import("../../../store/fitCurveRecordStore")).then((m) => records.forEach((r) => m.publishFitCurveRecord(r))).catch(onLoadFailure);
      setShown(null);
      stamp.record(launchKey);
      setResult({ fit, members, overlays, weighting: plan.text });
    } catch (e) {
      if (mode === "compare") setComparison(null);
      if (!(e instanceof JobCancelledError)) setFailure(failureOf(e, "global fit failed"));
    } finally {
      op.end();
      jobRef.current = null;
      setBusy(false);
      setProgress(null);
      setProgressFraction(null);
    }
  }

  async function cancel(): Promise<void> {
    const id = jobRef.current;
    if (!id) return;
    try {
      await cancelJob(id);
    } catch {
      /* already terminal — the poll loop settles it */
    }
  }

  function show(i: number): void {
    const m = result?.members[i];
    if (!m || stale) return;
    setShown(i);
    if (m.datasetId !== activeId) setActive(m.datasetId);
  }

  async function toReport(): Promise<void> {
    if (!result || !model || stale) return;
    setReporting(true);
    try {
      const { fit, members } = result;
      const sharedNames = fit.shared.map((g) => fit.paramNames[g.paramIdx] ?? g.name);
      const refs = [...new Set(members.map((m) => m.datasetId))].map((id) => ({
        kind: "dataset",
        id,
        name: datasets.find((d) => d.id === id)?.name ?? id,
      }));
      const title = `Global ${model.name} fit`;
      const { report } = await reportEmit({
        kind: "stats_table",
        records: reportRecords(fit, members),
        title,
        caption: `${members.length} series${fit.datasetModels ? ` (models: ${fit.datasetModels.join(", ")})` : ""}; shared: ${sharedNames.join(", ") || "none"}; reduced χ² = ${fmtNum(fit.chiSqRed)}; AIC = ${fmtNum(fit.AIC)}; BIC = ${fmtNum(fit.BIC)}`,
        source_refs: refs,
      });
      addReportWithProvenance(title, report, activeId);
    } catch (e) {
      setFailure({ message: `could not add to report — ${e instanceof Error ? e.message : "unknown error"}`, refusal: false });
    } finally {
      setReporting(false);
    }
  }

  return {
    source,
    setSource: (s) => {
      setSourceState(s);
      setPicked(null);
    },
    candidates,
    missing,
    picked: pickedKeys,
    togglePick: (key) =>
      setPicked(pickedKeys.includes(key) ? pickedKeys.filter((k) => k !== key) : [...pickedKeys, key]),
    rows,
    memberModels,
    setMemberModel: (key, name) => setMemberModels((cur) => ({ ...cur, [key]: name })),
    multi,
    sharedX,
    sharedRows,
    overrides,
    setOverride: (key, range) => setOverrides((cur) => {
      const { [key]: _gone, ...rest } = cur;
      return range && (range.range || range.rowRange) ? { ...rest, [key]: range } : rest;
    }),
    setRow: (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r))),
    shared,
    setShared: (i, v) =>
      setSharedFlags((s) => {
        const next = model ? model.paramNames.map((_, j) => s[j] ?? false) : [...s];
        next[i] = v;
        return next;
      }),
    busy,
    progress,
    progressFraction,
    error,
    refusal: failure?.refusal === true,
    run,
    comparison,
    cancel,
    result,
    stale,
    shownIndex,
    show,
    weighting,
    reporting,
    toReport,
  };
}
