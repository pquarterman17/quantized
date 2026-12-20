// Peak analyzer — the mixed-shape model fit engine (audit P2.4 slice 2):
// per-peak shapes, background, the editable parameter table, the
// `/api/peaks/model-fit` round trip and its plot overlays. usePeakWizard owns
// the working data and the candidates; this hook owns everything about the
// model, so the wizard hook stays a thin orchestrator.
//
// ONE CONTENT KEY drives everything that depends on the inputs: the active
// dataset id, the included candidates, the recipe's shape / background degree
// / width link, the engine, and a digest of the working x and y and of the
// per-point σ sent as `y_err` (so a range, baseline, toggle/add/remove-peak,
// error-column or same-id data change all move it).
//   * Parameters (slice 3): the USER'S EDITS live in the recipe's fit section
//     (`fit`, lib/peakRecipeFit.ts — engine, per-peak shapes, background, and
//     field-level parameter edits by stable name), so they save and load with
//     the recipe. The table is `buildSetup` (./peakModelParams): re-seeded
//     from the current data on every input change, the Share-FWHM flag
//     applied, then every stored edit re-applied on top. The wizard renumbers
//     the edits when a peak leaves or re-joins the model, so an edit stays
//     with its peak (an excluded peak's come back on re-include).
//   * Results: any key change DROPS the result, the in-flight request and our
//     overlays — no hand-placed invalidation calls. A table edit after a fit
//     leaves the result visible but STALE: its overlays come off, and the
//     wizard blocks integrate/report on it until a re-fit.
//
// REQUESTS. The repo's sequencing pattern (useCrystalCalc's `crSeq`, the
// calculators' `seq.current !== id`) plus useReflFit's AbortController: every
// run, cancel and reset bumps `seq`, and a response whose id is no longer
// current writes nothing — so a slow, superseded or cancelled fit can never
// overwrite a newer one. Aborting only stops the CLIENT waiting; the
// synchronous backend fit still finishes (its 30 s cap bounds it).
//
// OVERLAYS. The model (+ the step-① baseline, since the fit ran on the
// subtracted trace) goes to the store's `fitOverlay`; the fitted background
// (+ that baseline) replaces the baseline preview in `baselineOverlay`, rows
// mapped 1:1 by position (./modelFitOverlay). Both are taken back only while
// still ours — a compare-and-set inside `useApp.setState`'s updater, so this
// hook never subscribes to those slices. Taking them back within one dataset
// restores the step-① preview; across a dataset switch it only clears (the
// baseline in hand belongs to the OLD dataset). Components and residuals have
// no plot slot; the step's own preview (ModelFitPreview) draws them.
//
// PUBLISH (audit P2.1 uncertainties). "Publish to peak table" writes the
// CURRENT, converged result as the dataset's durable `PeakTable`, standard
// errors and shapes included (./modelFitPeakTable). What the table needs
// beyond the response is captured WHEN THE FIT LANDS — the dataset record
// the fit ran on (hashed once, at publish time, so a fit that is never
// published never pays for it; records are immutable, so it is still the
// fit-time data), the x channel, the recipe name and the baseline actually
// subtracted, the background under each centre — never re-read from the live
// inputs, which may have moved on. Once published, the button stays disabled
// while that table is still the dataset's (an Undo or a later write
// re-enables it and drops the note). Replacing an existing table asks first
// (store/peakTables' shared `confirmReplacingPeakTable`). One publish runs at
// a time and Fit is blocked meanwhile; a re-fit, reset or dataset switch that
// still happens during it (the dataset resolving, say) CANCELS the write —
// the store re-checks `seq` after its await, before writing. A refusal or
// failure is ALWAYS shown: it lives in its own state (`refusal`, keyed by the
// dataset) that `reset` does not clear, because resolving a pending preview
// swaps the record and resets this hook AFTER the refusal was set (the store
// update renders in a later task). The next Fit or Publish clears it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fitPeakModel, type PeakModelFitResponse } from "../../../lib/api/peaks";
import type { PeakTable } from "../../../lib/peakTable";
import { plural } from "../../../lib/plural";
import type { PeakRecipe } from "../../../lib/peakwizard";
import { DEFAULT_FIT, type FitEngine, type PeakRecipeFit } from "../../../lib/peakRecipeFit";
import type { BaselineOverlay, Dataset, FitOverlay, OverlayBinding } from "../../../lib/types";
import { confirmReplacingPeakTable, incomingPeaks, publishBuiltPeakTable } from "../../../store/peakTables";
import { useApp } from "../../../store/useApp";
import { curveToRows, segmentRows, segmentToFullRows } from "./modelFitOverlay";
import { modelFitPublishProblem, peakBackgrounds, peakTableFromModelFit, type ModelFitPublishContext } from "./modelFitPeakTable";
import { setupProblems } from "./modelSetupChecks";
import { fitsWindowsOnly } from "./peakFitWindowRule";
import { modelFitReview, seedsOf, type FitSeed, type ModelFitReview } from "./modelFitReview";
import {
  backgroundNote,
  buildSetup,
  fwhmShared,
  modelFitBody,
  patchParam,
  recordEdits,
  shapeFromGlobal,
  startFromFit,
  withShareFwhm,
  type ModelBackground,
  type ModelParam,
  type ModelSetup,
  type ModelShape,
  type SeedPeak,
} from "./peakModelParams";

export type { FitEngine };

export interface ModelFitState {
  engine: FitEngine;
  setEngine: (e: FitEngine) => void;
  setup: ModelSetup;
  /** Why the defaults differ from the recipe (no equivalent here). */
  shapeNote: string | null;
  bgNote: string | null;
  setShape: (peak: number, shape: ModelShape) => void;
  setBackground: (bg: ModelBackground) => void;
  patch: (name: string, patch: Partial<Omit<ModelParam, "name">>) => void;
  fwhmShared: boolean;
  toggleShareFwhm: () => void;
  resetSetup: () => void;
  /** Client-side mirror of the backend's parameter rules; Fit is blocked
   *  while non-empty. */
  problems: string[];
  busy: boolean;
  error: string | null;
  /** `error` is a refusal (nothing to fit / a bad table), not a failed request. */
  errorRefusal: boolean;
  notice: string | null;
  result: PeakModelFitResponse | null;
  /** The verdict on the result's peaks (./modelFitReview); null before a fit. */
  review: ModelFitReview | null;
  /** "N of M found peaks fitted" when the fit left some out, else null. */
  peaksFitted: { fitted: number; found: number } | null;
  /** The fit uses only the data around each peak, not every point in range. */
  windowed: boolean;
  /** The table changed since `result` was fitted: not reportable. */
  stale: boolean;
  run: () => Promise<void>;
  cancel: () => void;
  /** Why the result cannot be published to the peak table, or null. */
  publishBlock: string | null;
  /** Write the result as the dataset's durable peak table (with errors). */
  publishToTable: () => Promise<void>;
  /** The last publish's outcome, cleared by any new fit, reset or table
   *  edit; a success note shows only while its table is still the dataset's. */
  publishNote: { ok: boolean; text: string } | null;
  /** This fit is the dataset's current peak table. */
  published: boolean;
  publishing: boolean;
  startFromResult: () => void;
  /** Drop the result, any in-flight request and our overlays. Stable. */
  clear: () => void;
  /** Closing the panel: stop any request and let go of the result's curve
   *  and fitted background WITHOUT clearing them -- a model fit is figure
   *  content (gap audit 5 lane C), like a Curve Fit kept on close. Stable. */
  release: () => void;
}

/** What a saved table records of a chosen range (`PeakTableProvenance.rowIds` / `.fitRange`). */
type FitSubset = Pick<ModelFitPublishContext, "rowIds" | "fitRange">;

export interface ModelFitInputs {
  active: Dataset | null;
  segment: { x: number[]; kept: number[]; yKey: number; binding: OverlayBinding; subset?: FitSubset } | null;
  workingY: number[] | null;
  /** 1σ per segment point (the designated error column), or null = unweighted. */
  yErr?: number[] | null;
  baseline: (number | null)[] | null;
  baselineOn: boolean;
  peaks: SeedPeak[];
  /** Found peaks this fit leaves out (past the cap, or unticked): only the fitted peaks' windows are fitted then. */
  leftOut?: { center: number; fwhm: number }[];
  /** The XRD search refused features still in the data (./peakFitWindowRule `fitsWindowsOnly`). */
  setAside?: boolean;
  model: PeakRecipe["model"];
  /** The recipe's fit section — the single store of the user's edits. */
  fit: PeakRecipeFit;
  setFit: (update: (fit: PeakRecipeFit) => PeakRecipeFit) => void;
  /** Provenance for a publish: the plotted x channel the segment was cut
   *  from, the recipe's name and its step-① baseline method. */
  xKey?: number | null;
  recipeName?: string;
  baselineMethod?: string;
  /** "down": the peaks are dips (the table's heights start negative, bounded above by 0). */
  direction?: "up" | "down";
}

/** A landed fit plus what a publish needs from the moment it landed. */
interface Ran {
  result: PeakModelFitResponse;
  setup: string;
  /** The dataset record the fit ran on (immutable). */
  dataset: Dataset;
  xKey: number | null;
  yKey: number;
  recipe: string | null;
  baseline: string;
  bgAtCenter: number[];
  /** What the fit started from and how many found peaks it left out: the verdict's inputs. */
  seeds: (FitSeed | null)[];
  leftOut: number;
  /** Which way the fitted peaks point. */
  direction: "up" | "down";
  /** The exact rows and range a chosen range kept (absent: the whole analysis view). */
  subset?: FitSubset;
}

function digest(v: readonly number[] | null | undefined): [number, number, number] {
  let s = 0;
  let w = 0;
  const a = v ?? [];
  for (let i = 0; i < a.length; i++) {
    s += a[i];
    w += a[i] * (i + 1);
  }
  return [a.length, s, w];
}

type Owned = { fit: FitOverlay | null; bg: BaselineOverlay | null };

export function useModelFit(inp: ModelFitInputs): ModelFitState {
  const { active, segment, workingY, baseline, baselineOn, peaks, model, fit, setFit } = inp;
  const leftOut = inp.leftOut ?? [];
  const windowed = fitsWindowsOnly(leftOut.length, inp.setAside ?? false);
  const engine = fit.engine;
  const setFitOverlay = useApp((s) => s.setFitOverlay);
  const setStatus = useApp((s) => s.setStatus);
  const setBaselineOverlay = useApp((s) => s.setBaselineOverlay);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorIsRefusal, setErrorIsRefusal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [ran, setRan] = useState<Ran | null>(null);
  const [publishNote, setPublishNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [refusal, setRefusal] = useState<{ datasetId: string; text: string } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishedTable, setPublishedTable] = useState<PeakTable | null>(null);
  const existingTable = useApp((s) => s.datasets.find((d) => d.id === active?.id)?.peakTable ?? null);
  const seq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const own = useRef<Owned>({ fit: null, bg: null });

  const activeId = active?.id ?? null;
  const key = useMemo(
    () => JSON.stringify([activeId, peaks, model.shape, model.bgDegree, model.linkMode, engine, inp.direction,
      digest(segment?.x), digest(workingY), inp.yErr ? digest(inp.yErr) : null]),
    [activeId, peaks, model.shape, model.bgDegree, model.linkMode, engine, segment, workingY, inp.yErr, inp.direction],
  );
  const setup = useMemo(
    () => buildSetup(peaks, fit, model, segment?.x ?? [], workingY ?? [], inp.direction),
    [peaks, fit, model, segment, workingY, inp.direction],
  );
  const setupJson = useMemo(() => JSON.stringify(setup), [setup]);
  const problems = useMemo(() => setupProblems(setup), [setup]);
  /** Record a table change (`next` derived from the CURRENT `setup`) as edits. */
  const edit = (next: ModelSetup) =>
    setFit((f) => ({ ...f, params: recordEdits(f.params, setup.params, next.params) }));
  const setShape = (i: number, s: ModelShape) =>
    setFit((f) => {
      const shapes = [...f.shapes];
      for (let j = shapes.length; j < i; j++) shapes[j] = null;
      shapes[i] = s;
      return { ...f, shapes };
    });

  // The step-① preview as usePeakBaseline draws it, for restoring.
  const previewRef = useRef<() => BaselineOverlay | null>(() => null);
  previewRef.current = () =>
    active && segment && baseline && baselineOn
      ? { datasetId: active.id, binding: segment.binding, y: segmentToFullRows(baseline, active, segment.kept) }
      : null;

  const dropOverlays = useCallback((restore: boolean) => {
    const { fit, bg } = own.current;
    own.current = { fit: null, bg: null };
    if (!fit && !bg) return;
    const preview = restore ? previewRef.current() : null;
    useApp.setState((s) => {
      const next: { fitOverlay?: null; baselineOverlay?: BaselineOverlay | null } = {};
      if (fit && s.fitOverlay === fit) next.fitOverlay = null;
      if (bg && s.baselineOverlay === bg) next.baselineOverlay = preview;
      return Object.keys(next).length ? next : s;
    });
  }, []);

  const reset = useCallback((restore: boolean) => {
    seq.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setRan(null);
    setError(null);
    setNotice(null);
    setPublishNote(null);
    setPublishedTable(null);
    dropOverlays(restore);
  }, [dropOverlays]);
  const clear = useCallback(() => reset(false), [reset]);
  const release = useCallback(() => {
    seq.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    own.current = { fit: null, bg: null }; // no longer ours: input edits never drop it now
  }, []);

  // Any input change invalidates: within one dataset the preview comes back;
  // across a switch we only clear. Unmount (the panel closing) RELEASES: the
  // committed curve stays on the figure.
  const lastActive = useRef(activeId);
  useEffect(() => {
    const same = lastActive.current === activeId;
    lastActive.current = activeId;
    reset(same);
  }, [key, activeId, reset]);
  useEffect(() => () => release(), [release]);

  const stale = ran !== null && ran.setup !== setupJson;
  useEffect(() => {
    if (!stale) return;
    dropOverlays(true);
    setPublishNote(null); // "published" no longer describes what is on screen
  }, [stale, dropOverlays]);

  const publish = (res: PeakModelFitResponse, ds: Dataset, seg: { x: number[]; kept: number[]; binding: OverlayBinding }) => {
    const n = ds.data.time.length;
    const segToRow = segmentRows(ds, seg.kept);
    const offsets = baselineOn && baseline ? baseline : null;
    const c = res.curves;
    const curve: FitOverlay = { datasetId: ds.id, binding: seg.binding, y: curveToRows(c.x, c.model, seg.x, segToRow, n, offsets) };
    const bg = res.background.kind === "none" && !offsets
      ? null
      : { datasetId: ds.id, binding: seg.binding, y: curveToRows(c.x, c.background, seg.x, segToRow, n, offsets), fitOf: curve };
    own.current = { fit: curve, bg };
    setFitOverlay(curve);
    if (bg) setBaselineOverlay(bg);
  };

  const run = async () => {
    if (publishing) return; // a publish in flight must finish (or be refused) first
    if (!active || !segment || !workingY || peaks.length === 0) {
      setError("include at least one peak first");
      setErrorIsRefusal(true);
      return;
    }
    if (problems.length > 0) {
      setError(`fix the parameter table first: ${problems[0]}`);
      setErrorIsRefusal(true);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const id = ++seq.current;
    const sent = setupJson;
    setBusy(true);
    setError(null);
    setErrorIsRefusal(false);
    setNotice(null);
    setPublishNote(null);
    setRefusal(null);
    setPublishedTable(null);
    try {
      const fitted = peaks.map((p) => ({ center: p.center, fwhm: p.fwhm }));
      const res = await fitPeakModel(
        modelFitBody(setup, segment.x, workingY, inp.yErr, windowed ? fitted : undefined), controller.signal);
      if (seq.current !== id) return; // superseded — a newer run/cancel/reset owns this panel
      dropOverlays(false);
      setRan({
        result: res, setup: sent, dataset: active, xKey: inp.xKey ?? null, yKey: segment.yKey,
        recipe: inp.recipeName || null,
        // What was really subtracted: a failed or pending baseline leaves workingY raw.
        baseline: baselineOn && baseline ? inp.baselineMethod ?? "on" : "none",
        bgAtCenter: peakBackgrounds(res, segment.x, baselineOn ? baseline : null),
        seeds: seedsOf(setup.params, peaks.length), leftOut: leftOut.length, direction: inp.direction ?? "up",
        ...(segment.subset ? { subset: segment.subset } : {}),
      });
      publish(res, active, segment);
      // The status must match the result: a fit that stopped unconverged is not "fitted".
      if (res.success) setStatus(`fitted ${peaks.length} peak${plural(peaks.length)}`);
      else setStatus(`Peak fit ${/time limit/.test(res.message) ? "stopped at time limit" : "stopped"} — not converged`, "warn");
    } catch (e) {
      if (seq.current !== id) return;
      setError(e instanceof Error ? e.message : "model fit failed");
    } finally {
      if (seq.current === id) {
        setBusy(false);
        abortRef.current = null;
      }
    }
  };

  const cancel = () => {
    seq.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setNotice("fit cancelled — the server may still finish it; its answer will be ignored");
  };

  const published = publishedTable !== null && existingTable === publishedTable;
  const publishBlock = !ran
    ? "fit first"
    : stale
      ? "the parameters changed since this fit — re-fit before publishing"
      : published
        ? "already published: this fit is the dataset's peak table"
        : modelFitPublishProblem(ran.result);
  const publishToTable = async () => {
    if (!ran || publishBlock || publishing) return;
    const id = seq.current;
    const n = ran.result.peaks.length;
    // A refusal survives a reset (see the header); a success is `publishNote`.
    const datasetId = ran.dataset.id;
    const fail = (why: string) => setRefusal({ datasetId, text: `not published — ${why}` });
    setRefusal(null);
    setPublishing(true);
    try {
      if (!(await confirmReplacingPeakTable(ran.dataset.id, incomingPeaks(n, "this model fit")))) return;
      const out = await publishBuiltPeakTable(ran.dataset, (ds, fingerprint) =>
        peakTableFromModelFit(ran.result, ds, {
          xKey: ran.xKey, recipe: ran.recipe, baseline: ran.baseline, bgAtCenter: ran.bgAtCenter, fingerprint,
          ...ran.subset, direction: ran.direction,
        }, ds.peakTable), () => seq.current === id, ran.yKey, ran.xKey, ran.subset?.rowIds);
      if ("reason" in out) {
        fail(out.reason);
      } else {
        setPublishedTable(out.table);
        setPublishNote({ ok: true, text: `published ${n} peak${plural(n)} with their errors to the peak table` });
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : "publishing failed");
    } finally {
      setPublishing(false);
    }
  };

  const shared = fwhmShared(setup.params);
  return {
    engine,
    // Switching engine is a configuration change: `engine` is in the content
    // key, so the model's result and its plot curves go (the classic engine
    // draws none).
    setEngine: (e) => {
      if (e !== engine) setFit((f) => ({ ...f, engine: e }));
    },
    setup,
    shapeNote: shapeFromGlobal(model.shape) === "pseudo_voigt" && model.shape !== "Pseudo-Voigt"
      ? `${model.shape} has no mixed-model equivalent: peaks start as pseudo-Voigt (use the Classic engine for ${model.shape})`
      : null,
    bgNote: backgroundNote(model.bgDegree),
    setShape,
    setBackground: (bg: ModelBackground) => setFit((f) => ({ ...f, background: bg })),
    patch: (name, p) => edit(patchParam(setup, name, p)),
    fwhmShared: shared,
    // A flag, not tie edits (./peakModelParams `withShareFwhm`).
    toggleShareFwhm: () => setFit((f) => withShareFwhm(f, setup, !shared)),
    // Back to the seeded defaults: every shape, background and table edit
    // goes; the engine choice is not a table edit and stays.
    resetSetup: () => setFit((f) => ({ ...DEFAULT_FIT, engine: f.engine })),
    problems,
    busy,
    error,
    errorRefusal: error !== null && errorIsRefusal,
    notice,
    result: ran?.result ?? null,
    review: ran ? modelFitReview(ran.result, ran.seeds) : null,
    peaksFitted: ran && ran.leftOut > 0 ? { fitted: ran.seeds.length, found: ran.seeds.length + ran.leftOut } : null,
    windowed,
    stale,
    run,
    cancel,
    publishBlock,
    publishToTable,
    publishNote: refusal && refusal.datasetId === activeId
      ? { ok: false, text: refusal.text }
      : publishNote?.ok && !published ? null : publishNote,
    published,
    publishing,
    startFromResult: () => {
      if (ran) edit({ ...setup, params: startFromFit(setup.params, ran.result.parameters) });
    },
    clear,
    release,
  };
}
