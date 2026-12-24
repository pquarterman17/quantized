// Map stack fit workshop — state hook. Picks a stack (maps on one grid) and a
// value of the independent variable per map, runs the per-pixel fit through the
// job queue (/api/map-stack-fit/job, progress + cancel), and commits one new
// map per output (each parameter, its standard error, reduced chi-square, the
// converged flag) in ONE undo step. Each output is linked to every layer: a
// change to any of them marks it out of date. Nothing is written until the
// job is done, so a cancel leaves nothing behind.

import { useEffect, useMemo, useRef, useState } from "react";

import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { listFitModels } from "../../../lib/api/curvefit";
import { submitStackFit, type StackFitResult } from "../../../lib/api/mapStackFit";
import { cancelJob, JobCancelledError, pollJob } from "../../../lib/jobs";
import type { Dataset, FitModel } from "../../../lib/types";
import { commitBatchOutputs } from "../../../store/commitBatchOutputs";
import type { CustomFitModel } from "../../../lib/fitmodels";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { useSavedFitModels } from "../curvefit/useSavedFitModels";
import { pairErrorMaps } from "./stackErrorPairing";
import { EQUATION_MODEL, useStackEquation } from "./useStackEquation";
import { buildStackRequest, emptyRows, summaryLines, type ParamRow, type StackForm } from "./stackForm";
import { SAVED_PREFIX, seedRows } from "./stackSavedModels";
import { guessLayerValues, type LayerGuess } from "./stackGuess";

export const MAP_STACK_FIT_PRODUCER = { id: "map-stack-fit", label: "Map stack fit", version: 1 } as const;

const isMap = (d: Dataset): boolean => d.data.metadata?.["is2D"] === true;
const shapeKey = (d: Dataset): string => JSON.stringify(d.data.metadata?.["map_shape"] ?? null);
const DEFAULT_MODEL = "Exponential Decay";

export interface MapStackFitState {
  maps: { id: string; name: string; shape: string }[];
  selected: string[];
  /** The ticked maps, in list order. */
  layers: { id: string; name: string }[];
  /** Maps that may be an error map: same grid as the stack, not a layer themselves. */
  errorChoices: { id: string; name: string }[];
  errorOf: (layerId: string) => string;
  setErrorOf: (layerId: string, errId: string) => void;
  toggle: (id: string) => void;
  guess: LayerGuess;
  xText: (id: string) => string;
  setX: (id: string, text: string) => void;
  models: FitModel[];
  model: FitModel | undefined;
  /** Why the typed equation cannot run (null when it is valid or not in use). */
  equationError: string | null;
  /** Layer ids whose error map was paired by name (a pick by hand replaces it). */
  pairedByName: ReadonlySet<string>;
  form: StackForm;
  setForm: (patch: Partial<Omit<StackForm, "rows">>) => void;
  setModel: (name: string) => void;
  /** Curve Fit's saved equations (read-only) and the one the equation box came from. */
  savedModels: readonly CustomFitModel[];
  savedName: string | null;
  setRow: (k: number, patch: Partial<ParamRow>) => void;
  busy: boolean;
  progress: number;
  message: string;
  error: string | null;
  summary: string[];
  run: () => Promise<void>;
  cancel: () => void;
}

export function useMapStackFit(): MapStackFitState {
  const active = useActiveDataset();
  const datasets = useApp((s) => s.datasets);
  const resolveDataset = useApp((s) => s.resolveDataset);
  const allMaps = useMemo(() => datasets.filter(isMap), [datasets]);
  const [pick, setPick] = useState<string[] | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [errPick, setErrPick] = useState<Record<string, string>>({});
  const [models, setModels] = useState<FitModel[]>([]);
  const [form, setFormState] = useState<StackForm>({ model: DEFAULT_MODEL, equation: "", xLabel: "", keepUnconverged: false, weighting: "none", rows: [] });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string[]>([]);
  const jobRef = useRef<string | null>(null);
  const savedModels = useSavedFitModels().models;
  const [savedName, setSavedName] = useState<string | null>(null);
  const saved = savedModels.find((m) => m.name === savedName) ?? null;

  useEffect(() => {
    let alive = true;
    listFitModels().then((r) => {
      if (!alive) return;
      setModels(r.models);
      const m = r.models.find((x) => x.name === DEFAULT_MODEL) ?? r.models[0];
      if (m) setFormState((f) => ({ ...f, model: m.name, rows: emptyRows(m) }));
    }).catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "could not load the fit models"));
    return () => { alive = false; };
  }, []);

  // Until the user ticks something: the active map and every other map on the same grid
  // that is not the error map of one of them.
  const selected = useMemo(() => {
    if (pick) return pick.filter((id) => allMaps.some((d) => d.id === id));
    const a = allMaps.find((d) => d.id === active?.id);
    if (!a) return [];
    // a map that pairs (by the stack's own name rule) as another listed map's error map is not
    // a layer: ticking it corrupts the stack. That holds for the focused map too (its partner
    // is the layer and it is the partner's error map); the user can tick any.
    const same = allMaps.filter((d) => shapeKey(d) === shapeKey(a));
    const errMaps = new Set(Object.values(pairErrorMaps(same, same)));
    return same.filter((d) => !errMaps.has(d.id)).map((d) => d.id);
  }, [pick, allMaps, active?.id]);
  const layers = useMemo(() => allMaps.filter((d) => selected.includes(d.id)), [allMaps, selected]);
  const guess = useMemo(() => guessLayerValues(layers), [layers]);
  const eq = useStackEquation(form.model === EQUATION_MODEL, form.equation);
  const model = form.model === EQUATION_MODEL ? eq.model : models.find((m) => m.name === form.model);
  const eqKey = eq.model?.paramNames.join("\u0000");
  // the equation's parameters are the rows: a changed parameter list starts them afresh
  useEffect(() => { if (form.model === EQUATION_MODEL) setFormState((f) => ({ ...f, rows: seedRows(saved, eq.model?.paramNames ?? []) })); }, [eqKey, form.model]); // eslint-disable-line react-hooks/exhaustive-deps -- saved/eq.model omitted: reseeding on them would wipe typed rows

  const errorChoices = useMemo(() => {
    const ref = layers[0];
    return ref ? allMaps.filter((d) => !selected.includes(d.id) && shapeKey(d) === shapeKey(ref)).map((d) => ({ id: d.id, name: d.name })) : [];
  }, [allMaps, layers, selected]);
  // A pick whose map is gone, ticked as a layer, or off the stack's grid counts as unpicked.
  const paired = useMemo(() => pairErrorMaps(layers, errorChoices), [layers, errorChoices]);
  const errorOf = (layerId: string): string => {
    const id = errPick[layerId] ?? paired[layerId] ?? "";
    return errorChoices.some((c) => c.id === id) ? id : "";
  };
  const pairedByName = new Set(layers.filter((d) => errPick[d.id] === undefined && paired[d.id] !== undefined).map((d) => d.id));

  const xText = (id: string): string => edits[id] ?? guess.values[layers.findIndex((d) => d.id === id)] ?? "";

  const run = async (): Promise<void> => {
    if (!model) return;
    setError(null);
    setSummary([]);
    setBusy(true);
    setProgress(0);
    try {
      const full: Dataset[] = [];
      for (const d of layers) {
        const r = await resolveDataset(d.id);
        if (!r) throw new Error(`${d.name} is unavailable`);
        full.push(r);
      }
      const errFull: (Dataset | null)[] = [];
      if (form.weighting !== "none") {
        for (const d of layers) {
          const id = errorOf(d.id);
          const r = id ? await resolveDataset(id) : null;
          if (id && !r) throw new Error("an error map is unavailable");
          errFull.push(r ?? null);
        }
      }
      const b = buildStackRequest(
        form, model, full.map((d) => ({ name: d.name, data: d.data })), full.map((d) => xText(d.id)),
        errFull.map((e) => (e ? { name: e.name, data: e.data } : null)),
      );
      if ("error" in b) { setError(b.error); return; }
      const { job_id } = await submitStackFit(b.req);
      jobRef.current = job_id;
      const res = await pollJob<StackFitResult>(job_id, (f, m) => { setProgress(f); setMessage(m); });
      const [first, ...rest] = full;
      const computed = (d: Dataset) => ({ id: d.id, computedOn: analysisDataFingerprint(d) });
      const label = `${first!.name} + ${rest.length} · ${form.model === EQUATION_MODEL ? "equation" : model.name} fit`;
      const settings: Record<string, unknown> = Object.fromEntries(Object.entries(b.req).filter(([k]) => k !== "datasets" && k !== "error_datasets"));
      const errUsed = errFull.filter((e): e is Dataset => e !== null);
      if (errUsed.length) settings.error_maps = errUsed.map((e) => e.name);
      const report = commitBatchOutputs(
        "Map stack fit",
        res.outputs.map((o) => ({
          name: o.name,
          request: {
            producer: MAP_STACK_FIT_PRODUCER,
            sourceId: first!.id,
            computedOn: computed(first!).computedOn,
            alsoFrom: [...rest, ...errUsed].map(computed),
            settings: { ...settings, output: o.name },
            output: () => ({ name: `${label} · ${o.name}`, data: o.dataset }),
          },
        })),
      );
      setSummary([...summaryLines(res.summary), ...report.refused]);
    } catch (e) {
      if (!(e instanceof JobCancelledError)) setError(e instanceof Error ? e.message : "stack fit failed");
      else setSummary(["Cancelled: nothing was added."]);
    } finally {
      jobRef.current = null;
      setBusy(false);
    }
  };

  return {
    maps: allMaps.map((d) => ({ id: d.id, name: d.name, shape: shapeKey(d) })),
    selected,
    layers: layers.map((d) => ({ id: d.id, name: d.name })),
    errorChoices,
    errorOf,
    setErrorOf: (layerId, errId) => setErrPick((e) => ({ ...e, [layerId]: errId })),
    toggle: (id) => setPick(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]),
    guess,
    xText,
    setX: (id, text) => setEdits((e) => ({ ...e, [id]: text })),
    models,
    model,
    equationError: eq.error,
    pairedByName,
    form,
    setForm: (patch) => {
      if (patch.equation !== undefined && patch.equation !== saved?.equation) setSavedName(null);
      setFormState((f) => ({ ...f, ...patch }));
    },
    setModel: (name) => {
      const pick = name.startsWith(SAVED_PREFIX) ? savedModels.find((m) => m.name === name.slice(SAVED_PREFIX.length)) : undefined;
      setSavedName(pick?.name ?? null);
      if (pick) setFormState((f) => ({ ...f, model: EQUATION_MODEL, equation: pick.equation, rows: seedRows(pick, pick.params) }));
      else setFormState((f) => ({ ...f, model: name, rows: emptyRows(models.find((m) => m.name === name)) }));
    },
    savedModels,
    savedName: saved ? saved.name : null,
    setRow: (k, patch) => setFormState((f) => ({ ...f, rows: f.rows.map((r, i) => (i === k ? { ...r, ...patch } : r)) })),
    busy,
    progress,
    message,
    error,
    summary,
    run,
    cancel: () => { const id = jobRef.current; if (id) void (async () => { try { await cancelJob(id); } catch { /* already finished */ } })(); },
  };
}
