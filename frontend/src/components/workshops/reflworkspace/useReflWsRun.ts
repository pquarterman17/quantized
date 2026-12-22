// Reflectometry workspace: run the compiled model. The hook takes the compiled
// request as an ARGUMENT (the model-core lane compiles the workspace model; this
// lane never reads the store model) and owns everything that happens around a
// run: /fit/job with cancel, the starting-point options (fringe seed ON by
// default, several starts, global search), saving the finished fit as a record,
// the out-of-date flag, DREAM, history, Add to report, Add fit curves, Send to
// figure, and "Apply to model" (which RETURNS the fitted values by wire name
// for the store owner to apply; this hook never writes the model).
//
// The request has the shape of the existing ReflFitRequest minus the measured
// points: the hook builds each channel from `bindings` exactly as the legacy fit
// does (reflFitRunPrep) and lays the compile step's per-channel `stack` over it.
// Store access is by selector only (the getState ratchet in architecture.test.ts).

import { useEffect, useMemo, useRef, useState } from "react";

import { reflFit, type ReflFitRequest, type ReflFitResult } from "../../../lib/api/reflectivity";
import { trackJob } from "../../../store/pendingOpActions";
import { nextDatasetId, useApp } from "../../../store/useApp";
import { strategyFields, type StrategyChoice } from "../reflectivity/FitStrategyOption";
import { effectiveWeighting, type ChannelBinding, type FitDataSettings } from "../reflectivity/reflFitData";
import { DEFAULT_MAX_NFEV } from "../reflectivity/reflFitModel";
import { presentIds, savedCurves } from "../reflectivity/reflFitCurves";
import { buildFitRecord, needsWorkspaceRecord } from "../reflectivity/reflFitRecordBuild";
import { useReflWsLive } from "./useReflWsLive";
import type { WsModel } from "../../../lib/reflWsModel";
import type { Compiled } from "./reflWsCompile";
import { recordGone, recordId, savedResult, type ReflFitRecord } from "../reflectivity/reflFitRecord";
import { prepareRunChannels } from "../reflectivity/reflFitRunPrep";
import type { RestoredSetup } from "../reflectivity/reflFitRestore";
import { useReflDream, type ReflDreamState } from "../reflectivity/useReflDream";
import { useReflFitCurveActions } from "../reflectivity/useReflFitCurveActions";
import { useReflFitFreshness } from "../reflectivity/useReflFitFreshness";
import { useReflFitHistory, type ReflFitHistory } from "../reflectivity/useReflFitHistory";
import type { ModelLayer, Radiation } from "../reflectivity/reflModelTypes";
import { fittedValues } from "./reflWsResults";

/** What a run needs from the compile step. */
export interface ReflWsRunPlan {
  /** The compiled request without its measured points: parameters, graded, mixture, ...
   *  `channels[i].stack` names channel i's sample ("S2".."S8"; absent = the primary). */
  request: Omit<ReflFitRequest, "channels" | "weighting"> & { channels?: { stack?: string | null }[] };
  /** The measured curves, one per fitted channel, in `request.channels` order. */
  bindings: ChannelBinding[];
  settings: FitDataSettings;
  /** The layer model the parameter names refer to, for the fit's stored record. */
  model: { layers: ModelLayer[]; radiation: Radiation; mixture?: { layers: ModelLayer[]; fraction: number } };
  /** The workspace model and what it compiled to: a fit of several samples or with constraints saves a version 2 record. */
  workspace?: { model: WsModel; compiled: Pick<Compiled, "params" | "channels"> };
  /** Why the model cannot be fitted as it stands (a compile problem): a run or an apply says so instead of going ahead. */
  blocked?: string | null;
}

export interface ReflWsRun {
  busy: boolean;
  error: string | null;
  /** The fit on show: the live one, else null. */
  result: ReflFitResult | null;
  liveRecord: ReflFitRecord | null;
  /** The result no longer matches the model, bindings, settings or data. */
  stale: boolean;
  starts: number;
  setStarts: (n: number) => void;
  /** "Start the thickness from the fringes" is the default; "global" is the slower search. */
  strategy: StrategyChoice;
  setStrategy: (c: StrategyChoice) => void;
  maxNfev: number;
  setMaxNfev: (n: number) => void;
  history: ReflFitHistory;
  dream: ReflDreamState;
  /** Why DREAM cannot run for this record, or null. */
  dreamBlocked: (record: ReflFitRecord) => string | null;
  run: () => Promise<void>;
  cancel: () => void;
  runDream: (record: ReflFitRecord) => Promise<void>;
  addToReport: () => Promise<void>;
  addCurves: () => string[];
  openLogPlot: () => void;
  sendToFigure: () => void;
  /** The fitted values by wire name, or null (with `error` set) when the fit is out of date. */
  applyToModel: () => Record<string, number> | null;
  curvesAdded: boolean;
}

const NO_OVERLAY = { current: null };
const noop = (): void => undefined;

export function useReflWsRun(plan: ReflWsRunPlan | null, onRestoreSetup?: (setup: RestoredSetup) => void): ReflWsRun {
  const datasets = useApp((s) => s.datasets);
  const resolveDataset = useApp((s) => s.resolveDataset);
  const setStatus = useApp((s) => s.setStatus);
  const [starts, setStarts] = useState(1);
  const [strategy, setStrategy] = useState<StrategyChoice>("fringes");
  const [maxNfev, setMaxNfev] = useState(DEFAULT_MAX_NFEV);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The fit on show lives in a store: leaving the workspace and coming back finds it.
  const result = useReflWsLive((s) => s.result);
  const liveRecord = useReflWsLive((s) => s.record);
  const curveIds = useReflWsLive((s) => s.curveIds);
  const setCurveIds = (ids: string[]): void => useReflWsLive.getState().set({ curveIds: ids });
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);

  const bindings = plan?.bindings ?? [];
  const settings = plan?.settings;
  const stacks = useMemo(() => (plan?.request.channels ?? []).map((c) => c.stack ?? null), [plan?.request.channels]);
  const hasStacks = stacks.some((s) => s);
  const model = useMemo(
    () => ({
      layers: plan?.model.layers ?? [],
      presets: [],
      radiation: plan?.model.radiation ?? ("xray" as Radiation),
      replaceLayers: noop,
      setRadiation: noop,
    }),
    [plan?.model.layers, plan?.model.radiation],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  // The settings a result depends on: the parameter table, graded layers and each channel's sample.
  const sentParams = useMemo(() => [plan?.request.parameters ?? [], stacks], [plan?.request.parameters, stacks]);
  const fresh = useReflFitFreshness({
    channels: bindings,
    settings: settings as FitDataSettings,
    sentParams,
    sentGraded: [plan?.request.graded ?? [], plan?.request.repeats ?? []],
    datasets,
    hasResult: result !== null,
    overlay: null,
    ownOverlay: NO_OVERLAY,
    setOverlay: noop,
  });
  // Back in the workspace with a fit on show: stamp it with the settings it was launched under.
  useEffect(() => {
    const launched = useReflWsLive.getState().launched;
    if (launched && useReflWsLive.getState().result) fresh.record(launched);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);
  const stale = result !== null && fresh.stale;

  const dream = useReflDream(datasets);
  const history = useReflFitHistory({
    hostId: bindings[0]?.datasetId ?? null,
    datasets,
    model,
    loadSetup: onRestoreSetup ?? noop,
    setGlobals: noop,
    setError,
  });

  function clearResult(): void {
    fresh.forget();
    useReflWsLive.getState().clear();
    setError(null);
  }

  // An undo that removed the live fit's record leaves nothing for the result to be the record OF.
  const liveGone = liveRecord != null && recordGone(liveRecord, datasets);
  useEffect(() => {
    if (liveGone) clearResult();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clearResult reads nothing that changes the outcome; re-run on the flag only
  }, [liveGone]);

  async function run(): Promise<void> {
    if (busy || !plan || !settings) return;
    if (plan.blocked) return setError(plan.blocked);
    if (bindings.length === 0) return setError("Choose the data to fit.");
    const id = ++runIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    clearResult();
    const op = trackJob("Reflectivity fit");
    op.cancellable(() => controller.abort());
    try {
      const weighting = effectiveWeighting(settings.weighting, bindings);
      const prepared = await prepareRunChannels(bindings, datasets, resolveDataset, settings, weighting);
      if (controller.signal.aborted) return;
      const launched = fresh.launch(bindings, settings, sentParams, [plan.request.graded ?? [], plan.request.repeats ?? []]);
      const { channels: _templates, ...rest } = plan.request;
      const body: ReflFitRequest = {
        ...rest,
        channels: prepared.built.map((b, i) => (stacks[i] ? { ...b.channel, stack: stacks[i] } : b.channel)),
        weighting,
        ...(starts > 1 ? { starts, seed: 0 } : strategyFields(strategy)),
        ...(maxNfev !== DEFAULT_MAX_NFEV ? { max_nfev: maxNfev } : {}),
      };
      const res = await reflFit(body, controller.signal, (f, m, st) => (st === "pending" ? op.queued() : op.progress(f, m)));
      if (id !== runIdRef.current) return;
      fresh.record(launched);
      const ws = plan.workspace;
      const keepSet = ws ? needsWorkspaceRecord(ws.compiled) : false;
      const record = buildFitRecord({
        id: recordId(nextDatasetId),
        seq: 0,
        fittedAt: new Date().toISOString(),
        parameters: (ws?.compiled.params ?? plan.request.parameters) as never,
        channels: prepared.saved,
        settings: { ...settings },
        weighting,
        graded: (plan.request.graded ?? []) as never,
        repeats: plan.request.repeats ?? [],
        layers: plan.model.layers,
        radiation: plan.model.radiation,
        ...(plan.model.mixture ? { mixture: plan.model.mixture } : {}),
        result: savedResult(res),
        curves: savedCurves(res, undefined, keepSet),
        workspace: ws ?? { model: undefined as never, compiled: { params: [], channels: [] } },
      });
      // Stored FIRST, so no render ever sees a live record the library lacks.
      const stored = history.publish(record);
      useReflWsLive.getState().set({ result: res, record: stored, launched });
      setStatus(`reflectivity fit: ${res.success ? "the optimiser stopped normally" : "did not converge"} after ${res.n_evaluations} evaluations`);
    } catch (e) {
      if (id !== runIdRef.current) return;
      if (controller.signal.aborted) setStatus("reflectivity fit cancelled");
      else setError(e instanceof Error ? e.message : "The reflectivity fit failed.");
    } finally {
      op.end();
      if (id === runIdRef.current) {
        abortRef.current = null;
        setBusy(false);
      }
    }
  }

  function cancel(): void {
    abortRef.current?.abort();
  }

  const actions = useReflFitCurveActions({
    result,
    stale,
    liveRecord,
    datasets,
    curveIds,
    setCurveIds,
    fitRadiation: plan?.model.radiation ?? null,
    radiation: plan?.model.radiation ?? "xray",
  });

  /** Each channel's sample stack: a version 2 record names it; the live fit knows it; any other record has one sample. */
  function stacksOf(record: ReflFitRecord): (string | null)[] | undefined {
    if (record.version >= 2) return record.request.channels.map((c) => ((c as { sample?: string }).sample && (c as { sample?: string }).sample !== "S1" ? (c as { sample: string }).sample : null));
    return record.id === liveRecord?.id && hasStacks ? stacks : undefined;
  }

  function dreamBlocked(record: ReflFitRecord): string | null {
    return dream.blocked(record);
  }

  async function runDream(record: ReflFitRecord): Promise<void> {
    const why = dreamBlocked(record);
    if (why) return setError(why);
    await dream.run(record, stacksOf(record));
  }

  async function addToReport(): Promise<void> {
    const record = liveRecord ?? history.selected;
    if (record) await history.addToReport(record);
  }

  function applyToModel(): Record<string, number> | null {
    if (!result) return null;
    if (plan?.blocked) {
      setError(`cannot apply: ${plan.blocked}`);
      return null;
    }
    if (!stale) fresh.rebase();
    if (stale) {
      setError("The fit is out of date: its model, data or settings changed since it ran. Run it again before applying.");
      return null;
    }
    setStatus("applied the fitted values to the layer model");
    return fittedValues(result.parameters);
  }

  return {
    busy,
    error,
    result,
    liveRecord,
    stale,
    starts,
    setStarts,
    strategy,
    setStrategy,
    maxNfev,
    setMaxNfev,
    history,
    dream,
    dreamBlocked,
    run,
    cancel,
    runDream,
    addToReport,
    addCurves: actions.addCurves,
    openLogPlot: actions.openLogPlot,
    sendToFigure: actions.sendToFigure,
    applyToModel,
    // Added only while every one of them is still in the library: a deleted one is made again.
    curvesAdded: presentIds(curveIds, datasets),
  };
}
