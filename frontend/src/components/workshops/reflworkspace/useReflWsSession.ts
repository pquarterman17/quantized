// Reflectometry workspace: everything the shell wires together. The model
// (store), the library's data sets, the data settings, the compiled request,
// the run (useReflWsRun), the badges and the preview. The shell draws from the
// returned object and holds no logic of its own.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { reflPresets } from "../../../lib/api/reflectivity";
import type { Dataset, SldPreset } from "../../../lib/types";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useReflWsView } from "../../../store/reflWsView";
import { useReflDrag } from "./reflWsDragState";
import { useActiveDataset, useApp } from "../../../store/useApp";
import {
  channelLambda,
  defaultXKind,
  DEFAULT_SETTINGS,
  effectiveWeighting,
  probeRadiation,
  type ChannelBinding,
  type FitDataSettings,
} from "../reflectivity/reflFitData";
import type { Radiation, WsData, WsModel } from "./reflWsTypes";
import { activeData, activeModel } from "../../../lib/reflWsActive";
import type { DataEdits } from "./DataTab";
import { compile } from "./reflWsCompile";
import { repeatSummary } from "./reflWsRepeatCompile";
import { fromRecord } from "./reflWsFromLegacy";
import { applyFitted, starterModel, toModelLayers, withMaterial, withRadiation } from "./reflWsModelOps";
import { shownPlotInput } from "./reflWsShown";
import { resultBadges, type ResultsContext, type WsParamResult } from "./reflWsResults";
import { compileConstraintCheck } from "./reflWsValidate";
import { disableMixture, enableMixture, type MixtureStart } from "./reflWsMixtureOps";
import { useReflWsLive } from "./useReflWsLive";
import { gradedFitBlock } from "../reflectivity/reflGraded";
import { spinRefusal } from "../reflectivity/reflSpinGuard";
import { addSpecs, bindSpecs } from "./reflWsDataOps";
import { companions, specsOf } from "./reflWsGroups";
import { reconcileScale, scaleMixedNote } from "./reflWsScaleSeed";
import { applyBlockedReason } from "../reflectivity/reflFitModel";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import { useReflWsEntry } from "./useReflWsEntry";
import { useReflWsPreview } from "./useReflWsPreview";
import { useReflWsRun, type ReflWsRunPlan } from "./useReflWsRun";
import { useReflWsSettings } from "./useReflWsSettings";
import { clearBase, silently } from "./reflWsUndo";

/** The spin a second data set takes after the first (the other half of the pair). */
const blank = (datasetId: string): ChannelBinding => ({ datasetId, rCol: 0, drCol: null, dqCol: null, dqIsFwhm: false, spin: "none" });

/** The name the user gave a data set; a name the app made up ("Sample 1", from before data sets had names) is not one. */
const namedSet = (m: WsModel, id: string): string | null => {
  const label = m.samples.find((s) => s.id === id)?.label.trim();
  return label && !/^Sample \d+$/.test(label) ? label : null;
};

export function useReflWsSession() {
  const model = useReflWorkspace((s) => s.model);
  const setModel = useReflWorkspace((s) => s.setModel);
  const datasets = useApp((s) => s.datasets);
  const resolveDataset = useApp((s) => s.resolveDataset);
  const setStatus = useApp((s) => s.setStatus);
  const active = useActiveDataset();
  const settings = useReflWsSettings((s) => s.settings);
  const [presets, setPresets] = useState<SldPreset[] | null>(null);
  const datasetsRef = useRef(datasets);
  datasetsRef.current = datasets;
  const resolveDatasetRef = useRef(resolveDataset);
  resolveDatasetRef.current = resolveDataset;

  useEffect(() => {
    let off = false;
    reflPresets().then((r) => !off && setPresets(r.presets)).catch(() => !off && setPresets([]));
    return () => {
      off = true;
    };
  }, []);

  // The first visit builds the starter model; later visits find the store's.
  useEffect(() => {
    if (presets && !useReflWorkspace.getState().model) {
      setModel(starterModel(presets, probeRadiation(active?.data.metadata) ?? "xray"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the presets arrive
  }, [presets]);

  const bindDataset = useCallback(
    (id: string, given?: Dataset) => {
      const ds = given ?? datasetsRef.current.find((d) => d.id === id);
      if (!ds || !useReflWorkspace.getState().model) return;
      // A lazy (not yet fetched) data set has no columns to suggest from yet: fetch it, then bind again unless the user has bound another since.
      if (ds.pending && !given) {
        void resolveDatasetRef.current(id).then((full) => {
          const now = useReflWorkspace.getState().model?.data;
          if (full && !full.pending && now?.every((d) => d.channel.datasetId === id)) bindDataset(id, full);
        });
      }
      clearBase();
      // The files that go with this one (the other cross sections of a refl1d stem) are bound with it, as one data set.
      const specs = specsOf(companions(ds, datasetsRef.current).map((f) => (f.id === ds.id ? ds : f))).map((sp) => (sp.channels.length ? sp : { ...sp, channels: [blank(ds.id)] }));
      // Binding the data a user chose is not an edit of theirs: Undo never takes the data away again.
      silently(() => {
        const cur0 = useReflWorkspace.getState().model;
        if (cur0) {
          const bound = bindSpecs(cur0, specs);
          useReflWorkspace.setState({ model: bound.model });
          if (bound.skipped) setStatus(`${bound.skipped} data sets or cross sections do not fit: the fit takes at most 8 data sets and 32 cross sections`, "warn");
        }
        useReflWsSettings.getState().reset({ ...DEFAULT_SETTINGS, xKind: defaultXKind(ds.data) });
        // Cross sections with a spin come from polarised neutrons, whatever else the file leaves unsaid.
        const probe = probeRadiation(ds.data.metadata) ?? (specs.some((sp) => sp.channels.some((c) => c.spin !== "none")) ? "neutron" : null);
        const cur = useReflWorkspace.getState().model;
        if (probe && cur && presets) useReflWorkspace.getState().setModel(withRadiation(cur, probe, presets));
      });
    },
    [presets, setStatus],
  );

  useReflWsEntry(model, presets, bindDataset);

  // An empty data list follows the library's active data set (a file just imported or selected).
  const empty = model !== null && model.data.length === 0;
  useEffect(() => {
    if (empty && active && presets) bindDataset(active.id);
  }, [empty, active?.id, active?.data.labels.length, presets, bindDataset]); // eslint-disable-line react-hooks/exhaustive-deps

  // The scale starts at the intensity the bound file states, on every way data get bound (import, choice, Add data set,
  // a lazy file arriving). Only an untouched scale moves: see reflWsScaleSeed.
  useEffect(() => {
    const m = useReflWorkspace.getState().model;
    const next = m ? reconcileScale(m, datasets) : m;
    if (m && next !== m) silently(() => useReflWorkspace.setState({ model: next }));
  }, [model, datasets]);

  const data: WsData[] = useMemo(() => model?.data ?? [], [model]);
  // What a fit, a preview and a record describe: the cross sections that are on.
  const channels = useMemo(() => activeData(data).map((d) => d.channel), [data]);
  const weighting = effectiveWeighting(settings.weighting, channels);
  const firstData = datasets.find((d) => d.id === channels[0]?.datasetId)?.data;
  const lambda = channelLambda(settings, firstData);
  const compiled = useMemo(() => (model ? compile(model) : null), [model]);

  const problems = useMemo(() => {
    const out = [...(compiled?.problems ?? [])];
    // A graded layer the fit cannot slice (no thickness, bad knots) is refused before it is sent, as the legacy window did.
    if (model && presets) {
      const graded = gradedFitBlock(toModelLayers(model.layers, presets, model.radiation));
      if (graded) out.push(graded);
    }
    if (data.length === 0) out.push("Choose the data to fit.");
    // A channel whose spin contradicts its file is refused by the run: said here, so the chip and the button say so first.
    for (const c of channels) {
      const ds = datasets.find((d) => d.id === c.datasetId);
      const label = ds?.data.labels?.[c.rCol] ?? "";
      const bad = ds && !ds.pending ? spinRefusal(ds.data.metadata, label, c.spin, `${ds.name} · ${label || "R"}`) : null;
      if (bad) out.push(bad);
    }
    if (settings.xKind === "twotheta" && lambda == null) out.push("The X-ray wavelength is unknown: enter λ to convert 2θ to Q.");
    return out;
  }, [compiled, model, presets, data.length, settings.xKind, lambda, channels, datasets]);

  const plan = useMemo<ReflWsRunPlan | null>(() => {
    if (!model || !compiled || !presets) return null;
    return {
      request: {
        parameters: compiled.params as unknown as ReflWsRunPlan["request"]["parameters"],
        ...(compiled.graded.length ? { graded: compiled.graded as unknown as ReflWsRunPlan["request"]["graded"] } : {}),
        ...(compiled.repeats.length ? { repeats: compiled.repeats } : {}),
        channels: compiled.channels.map((c) => ({
          stack: c.stack,
          ...(c.names ?? {}),
          ...(c.divergence !== undefined ? { angular_divergence: c.divergence } : {}),
          ...(c.instrument ? { wavelength: true as const } : {}),
          ...(namedSet(model, c.stack ?? "S1") ? { setName: namedSet(model, c.stack ?? "S1") as string } : {}),
        })),
      },
      bindings: channels,
      settings,
      model: {
        layers: toModelLayers(model.layers, presets, model.radiation),
        radiation: model.radiation,
        ...(model.mixture ? { mixture: { layers: toModelLayers(model.mixture.layers, presets, model.radiation), fraction: model.mixture.fraction.value } } : {}),
      },
      workspace: { model: activeModel(model), compiled },
      blocked: compiled.problems[0] ?? null,
    };
  }, [model, compiled, presets, channels, settings]);

  const restoreRef = useRef<() => void>(() => undefined);
  const fittedRef = useRef<(values: Record<string, number>) => void>(() => undefined);
  const run = useReflWsRun(plan, () => restoreRef.current(), (values) => fittedRef.current(values));

  /** "Restore setup": the saved fit's model, samples, constraints and data, back in the workspace. */
  restoreRef.current = () => {
    const rec = run.history.selected;
    if (!rec || !presets) return;
    const got = fromRecord(rec, datasetsRef.current, presets);
    if (typeof got === "string") return setStatus(got, "warn");
    clearBase();
    setModel(got.model);
    useReflWsSettings.getState().reset(rec.request.settings);
    if (got.skipped.length) setStatus(`restored without: ${got.skipped.join("; ")}`, "warn");
  };

  const apply = useCallback(
    (values: Record<string, number> | null) => {
      const cur = useReflWorkspace.getState().model;
      if (!values || !cur) return;
      const next = applyFitted(cur, values);
      if (next !== cur) useReflWorkspace.setState({ model: next });
    },
    [],
  );
  fittedRef.current = apply;

  // The live fit is on show until another saved fit is picked from the history; then that one is.
  const showingLive = run.result !== null && (run.history.pickedId === null || run.history.pickedId === run.liveRecord?.id);
  const resultParams = ((showingLive ? run.result : null)?.parameters ?? run.history.selected?.result.parameters) as WsParamResult[] | undefined;
  // A saved fit of the workspace names its own layers (version 2 and 3): the model on screen may be another stack by now.
  const shownWs = showingLive ? model : (run.history.selected?.model.ws ?? model);
  const errors = useReflWsView((s) => s.errors);
  const ctx: ResultsContext = useMemo(
    () => ({
      errors,
      layerIds: shownWs?.layers.map((l) => l.id) ?? [],
      layerNames: shownWs?.layers.map((l) => l.name) ?? [],
      secondLayerNames: shownWs?.mixture?.layers.map((l) => l.name) ?? [],
      domain: shownWs?.mixture?.domain === true,
      samples: shownWs?.samples ?? [],
      posterior: run.liveRecord?.posterior ?? run.history.selected?.posterior ?? null,
      stale: run.stale,
      // The repeats the SHOWN fit used: the live fit's model, or the saved fit's own.
      ...repeatSummary(showingLive ? (run.liveRecord?.model.ws ?? null) : (run.history.selected?.model.ws ?? null)),
    }),
    [shownWs, run.liveRecord, run.history.selected, run.stale, showingLive, errors],
  );
  const badges = useMemo(() => (resultParams ? resultBadges(resultParams, ctx) : {}), [resultParams, ctx]);

  const bands = run.liveRecord ? run.dream.bandsFor(run.liveRecord) : null;
    // After a drag the plots follow the model, not the fit that came before it (the table's fit-out-of-date chip says so).
  const draggedFit = useReflDrag((st) => st.fitDragged);
  const fitMoved = showingLive && run.stale && draggedFit !== null && draggedFit === run.result;
  const fitted = shownPlotInput(showingLive && !fitMoved ? run.result : null, bands, showingLive ? null : run.history.selected);
  const grid = useReflWsSettings((s) => s.grid);
  const preview = useReflWsPreview({ plan, weighting, datasets, resolve: resolveDataset, grid });
  const plotInput = fitted ?? preview;

  const keepSelection = (fn: (m: WsModel) => WsModel): void => {
    const st = useReflWorkspace.getState();
    if (!st.model) return;
    const next = fn(st.model);
    if (next === st.model) return;
    useReflWorkspace.setState({ model: next });
  };

  const setData = (next: WsData[]): void => useReflWorkspace.getState().setData(next);
  const dataEdits: DataEdits = {
    patchChannel: (i, patch) => {
      const cur = data[i];
      if (!cur) return;
      const channel: ChannelBinding = { ...cur.channel, ...patch };
      setData(data.map((d, k) => (k === i ? { ...d, channel } : d)));
    },
    edit: keepSelection,
    addGroup: (g) =>
      keepSelection((m) => {
        const added = addSpecs(m, specsOf(g.files));
        if (added.skipped) setStatus(`${added.skipped} data sets do not fit: the fit takes at most 8 data sets and 32 cross sections`, "warn");
        return added.model;
      }),
    pickDataset: bindDataset,
    settings: (patch: Partial<FitDataSettings>) => useReflWsSettings.getState().patch(patch),
    setRadiation: (r: Radiation) => keepSelection((m) => withRadiation(m, r, presets ?? [])),
  };

  return {
    model,
    presets: presets ?? [],
    ready: model !== null && presets !== null,
    datasets,
    settings,
    lambda,
    weighting,
    /** One sentence when the bound files cannot set one shared scale, else null. */
    scaleNote: scaleMixedNote(model, datasets),
    problems,
    run,
    badges,
    ctx,
    plotInput,
    /** The starting model's reduced chi-squared while no fit is on show (1/dR weighting only), else null. */
    startingChi2: fitted ? null : (preview?.startingReducedChi2 ?? null),
    showingLive,
    /** The plots draw the model as it stands (a fit of it, or the preview), not an older saved fit: only then can they be dragged. */
    modelOnShow: showingLive || !run.history.selected?.curves,
    fitMoved,
    plan,
    resolveDataset,
    dataEdits,
    validate: (expr: string, target: string): string | null => (model ? compileConstraintCheck(model, expr, target) : null),
    loadModel: (next: WsModel) => {
      clearBase();
      setModel(next);
    },
    /** Why a saved fit cannot be written into the model as it is now (its layers or radiation differ), or null. */
    savedApplyBlocked: (record: ReflFitRecord | null): string | null => {
      if (!record || !model || !presets) return null;
      const now = compiled?.repeats ?? [];
      const then = record.request.repeats ?? [];
      // A fit's values belong to its repeat groups: written into a model grouped another way they would be a different stack.
      if (JSON.stringify(now.map((r) => [r.first, r.last, r.count, r.stack ?? "A"])) !== JSON.stringify(then.map((r) => [r.first, r.last, r.count, r.stack ?? "A"]))) {
        return "This fit used different repeat groups from the model now. Restore its setup first, or set the groups back.";
      }
      return applyBlockedReason(record.model, toModelLayers(model.layers, presets, model.radiation), model.radiation);
    },
    editModel: keepSelection,
    hasStash: useReflWsLive((s) => s.mixtureStash !== null),
    /** Turn the mixture on (the second stack comes back from the stash if there is one) or off (it goes to the stash). */
    toggleMixture: (on: boolean, how: MixtureStart): void =>
      keepSelection((m) => {
        if (on) {
          const stash = useReflWsLive.getState().mixtureStash;
          useReflWsLive.getState().set({ mixtureStash: null });
          return enableMixture(m, stash, how);
        }
        const off = disableMixture(m);
        if (off.stash) useReflWsLive.getState().set({ mixtureStash: off.stash });
        return off.model;
      }),
    setRadiation: (r: Radiation) => keepSelection((m) => withRadiation(m, r, presets ?? [])),
    setMaterial: (layerId: string, name: string) => keepSelection((m) => withMaterial(m, layerId, name, presets ?? [])),
    applyToModel: () => apply(run.applyToModel()),
    applyValues: apply,
  };
}
