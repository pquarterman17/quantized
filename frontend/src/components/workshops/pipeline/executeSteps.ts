// Step executor (#6, shared by the pipeline runner and the #3 template batch).
// Replays runnable step kinds against ONE target dataset through the same
// store actions that recorded them. Module-level (not a hook) so the batch
// runner can drive it per file; callers own the pipelineRunning flag.

import { fitModel } from "../../../lib/api";
import { dropGapRows } from "../../../lib/api/finitePairs";
import { FIT_SUBSET_MISMATCH, fitDataForSpec } from "../../../lib/fitselection";
import { replayStarts } from "../../../lib/fitAutoStart";
import { fitReplayRefusal } from "../../../lib/fitReplayRefusal";
import { missingNormalisation } from "../../../lib/correctionRecorded";
import { fitSpecFromStepParams } from "../../../lib/fitStepDecode";
import { templateFitRequest } from "../../../lib/fitTemplateReplay";
import { sanitizeFitTemplate } from "../../../lib/fitTemplates";
import { statsVersionField } from "../../../lib/fitStatsVersion";
import { peakRangeNotes } from "../../../lib/fitPeakNotes";
import { dyForFit, weightRequestFields } from "../../../lib/fitweights";
import { validateExpression, type PipelineStep } from "../../../lib/pipeline";
import { rowsLeftOutSuffix } from "../../../lib/rowsLeftOutLine";
import { measuredViewPositions } from "../../../lib/measuredCut";
import { analysisData, analysisRowIds } from "../../../lib/rowstate";
import type { SignalBindOptions } from "../../../lib/signalRecipe";
import type { CalcResult, CorrectionParams } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import "../../../store/moreActionsReady"; // addFormula / updateFormula bodies (bundle diet slice 41): this module reads their boolean result

export type StepStatus = "ok" | "skipped" | "failed" | "warn";

export interface StepLogEntry {
  status: StepStatus;
  note?: string;
}

export interface ExecuteResult {
  log: Record<string, StepLogEntry>;
  /** Every fit-step result, in step order (the batch extracts outputs from
   *  the LAST one). */
  fits: CalcResult[];
  /** The dataset each fit in `fits` ran on (index-aligned) — `targetId`, or
   *  a transform step's output once one ran (P2.5). */
  fitTargets: string[];
  /** The dataset the run ended on (`targetId` unless a transform ran). */
  target: string;
  /** EVERY dataset a `transform` step created during this run, across every
   *  step, cumulative — for finding #3 (runTemplate.ts): a caller that needs
   *  to roll back exactly what THIS run created reads this instead of
   *  diffing the store's dataset list against a before/after snapshot, which
   *  would also catch an unrelated dataset a concurrent import created while
   *  this run awaited the backend. */
  created: string[];
  /** The outputs of the LAST `transform` step that actually ran — REPLACED,
   *  not accumulated, each time one runs, so a chain (stack, then transpose)
   *  reports only transpose's own output, never stack's now-superseded
   *  intermediate one. For finding #7: a caller stamping provenance wants
   *  every output the run's FINAL step produced (a split's children are
   *  siblings, equally final), not every dataset any step ever created —
   *  `created` above would also catch a chain's intermediate steps' outputs,
   *  which nothing should be reading any more once a later step consumed
   *  them. Empty when no transform step ran at all. */
  lastOutputs: string[];
}

/** A fit step's log entry. A fit that did not converge (exitFlag 0: its own `warnings` say why) or whose peak is
 *  not where the data are (`peakRangeNotes`, lib/fitPeakNotes.ts: the fit converged, only its meaning is in
 *  doubt) is a WARNING saying so in those words, never a clean "ok"; the numbers are kept either way. */
function fitLog(r: CalcResult, note: string): StepLogEntry {
  const said: string[] = [];
  if (r.exitFlag === 0) {
    const why = Array.isArray(r.warnings) ? r.warnings.filter((w): w is string => typeof w === "string").join("; ") : "";
    said.push(`the fit did not converge${why ? `: ${why}` : ""}`);
  }
  said.push(...peakRangeNotes(r).map((n) => n.text));
  return said.length ? { status: "warn", note: `${note} - flagged: ${said.join(" ")}` } : { status: "ok", note };
}

/** Cancellation carries the exact derived datasets created before the abort,
 * so a batch can remove its own partial work without diffing the whole store
 * (which could catch an unrelated concurrent import). */
export class PipelineCancelledError extends Error {
  readonly created: string[];

  constructor(created: readonly string[]) {
    super("pipeline cancelled");
    this.name = "AbortError";
    this.created = [...created];
  }
}

/** Run `steps` against dataset `targetId`. A failing step logs `failed` and
 *  the run continues (failure isolation), unless `stopOnFailure` (a run over a
 *  file: a later step's numbers would come from data the failed one never
 *  changed, as `qz run` stops there); disabled / ui / import steps are
 *  skipped with a note. `onProgress` fires after every step for live UIs. */
export async function executeSteps(
  steps: readonly PipelineStep[],
  targetId: string,
  onProgress?: (log: Record<string, StepLogEntry>) => void,
  signal?: AbortSignal,
  options?: SignalBindOptions & { stopOnFailure?: boolean },
): Promise<ExecuteResult> {
  const log: Record<string, StepLogEntry> = {};
  const fits: CalcResult[] = [];
  const fitTargets: string[] = [];
  const created: string[] = [];
  let lastOutputs: string[] = [];
  const store = () => useApp.getState();
  const throwIfCancelled = (): void => {
    if (signal?.aborted) throw new PipelineCancelledError(created);
  };

  // #38 deferred edge: a still-pending (preview-only) target must resolve to
  // full data before ANY step runs, or every step below would silently
  // compute on the small preview. This is the shared core for the interactive
  // pipeline run, the file batch, AND the folder batch (runTemplateOnFolder)
  // — the most dangerous case, since folder members are often datasets that
  // were never activated/rendered. Abort the whole run (no partial output)
  // rather than let some steps execute against wrong data.
  try {
    throwIfCancelled();
    await store().resolveDataset(targetId);
    throwIfCancelled();
  } catch (e) {
    if (signal?.aborted) throw new PipelineCancelledError(created);
    const note = `couldn't load full data — ${e instanceof Error ? e.message : "error"}`;
    for (const step of steps) log[step.id] = { status: "failed", note };
    onProgress?.({ ...log });
    return { log, fits, fitTargets, target: targetId, created, lastOutputs };
  }

  // The dataset each step acts on. A `transform` step (P2.5) derives a new
  // dataset and every later step continues on THAT output — the same thing
  // recording did, since the output became the active dataset.
  let target = targetId;
  // Set when a transform FAILS or is DISABLED: every later step was recorded
  // against that transform's output, which does not exist — running them on
  // the input instead would edit the user's source dataset in place. They
  // are skipped.
  let blockedBy: string | null = null;
  let blocker = "transform";
  // Recorded transform outputs -> this run's outputs (lib/transformReplay.ts),
  // so a later step's reference to an earlier step's output follows the replay.
  const produced = new Map<string, string | null>();
  for (const step of steps) {
    throwIfCancelled();
    if (!step.enabled || blockedBy) {
      if (step.kind === "transform") {
        (await import("../../../lib/transformReplay")).markNotReproduced(produced, step.params);
        if (!step.enabled) blockedBy ??= `${step.label} is disabled`;
      }
      log[step.id] = {
        status: "skipped",
        note: step.enabled ? `not run — an earlier ${blocker} did not run (${blockedBy})` : "disabled",
      };
      onProgress?.({ ...log });
      continue;
    }
    try {
      switch (step.kind) {
        case "expression": {
          const name = String(step.params.name ?? "");
          let expr = String(step.params.expr ?? "");
          if (step.params.errorSource === "sqrt" && typeof step.params.errorOf === "string") {
            // A recorded √Y error uses THIS file's counting time, not the one it was recorded on.
            const { sqrtExprFor } = await import("../../../store/computedErrorRun");
            expr = sqrtExprFor(target, step.params.errorOf) ?? expr;
          }
          if (step.params.derived === true) {
            // P2.5: re-derive on THIS target — its units, its fit, its bound
            // errors — exactly as the ƒx bar did when it was recorded.
            const { addDerivedColumn } = await import("../../../store/derivedColumnRun");
            const r = await addDerivedColumn(target, {
              name,
              expr,
              propagate: step.params.propagate === true,
              allowUnitMismatch: step.params.allowUnitMismatch === true,
            });
            throwIfCancelled();
            if (!r.ok) throw new Error(r.error);
            log[step.id] = { status: "ok" };
            break;
          }
          const err = validateExpression(
            expr,
            store().datasets.find((d) => d.id === target)?.data.labels.length ?? 0,
          );
          if (err) throw new Error(err);
          if (!store().addFormula(target, name, expr)) {
            throw new Error(store().status || "couldn't add the computed column");
          }
          // Gap audit 2 #14: a computed error column is re-bound as its series' error.
          if (typeof step.params.errorOf === "string") {
            const { bindReplayedError } = await import("../../../store/computedErrorRun");
            if (!bindReplayedError(target, name, step.params.errorOf)) throw new Error(`couldn't bind "${name}" as an error column`);
          }
          log[step.id] = { status: "ok" };
          break;
        }
        case "correction": {
          const params = (step.params.params ?? {}) as CorrectionParams;
          const bg = step.params.bg as { datasetId: string; interp: string } | undefined;
          // Without its background the step would report uncorrected numbers as corrected.
          if (bg) {
            const on = store().datasets.find((d) => d.id === target);
            const copyOf = (on?.data.metadata?.recipe_working_copy as { of?: { id?: unknown } } | undefined)?.of?.id;
            if (bg.datasetId === target || bg.datasetId === copyOf) throw new Error("this worksheet is the step's own background, so there is nothing to subtract from it");
            if (!store().datasets.some((d) => d.id === bg.datasetId)) throw new Error("the step's background worksheet is not loaded");
          }
          // false: failed, reason on the status line. null: a newer request
          // took over, so this step was not applied. Neither is "ok".
          const applied = await store().applyCorrections(target, params, bg);
          if (!applied) throw new Error(applied === null ? "a newer corrections request on this dataset replaced this step" : store().status);
          throwIfCancelled();
          const skipped = missingNormalisation(params);
          log[step.id] = { status: "ok", ...(skipped ? { note: skipped } : {}) };
          break;
        }
        case "reset": {
          store().resetCorrections(target);
          log[step.id] = { status: "ok" };
          break;
        }
        case "fit": {
          const ds = store().datasets.find((d) => d.id === target);
          const d = analysisData(ds);
          if (!ds || !d || d.values.length === 0) throw new Error("no data to fit");
          const leftOut = rowsLeftOutSuffix(ds); // every fit below reads the analysis rows of THIS worksheet
          // A Curve Fit template step replays the template's own weighting,
          // starts/bounds/holds and X range (lib/fitTemplateReplay.ts).
          const tmpl = sanitizeFitTemplate(step.params.fitTemplate);
          if (tmpl) {
            const { request, notes } = await templateFitRequest(ds, tmpl);
            const r = signal ? await fitModel(request, signal) : await fitModel(request);
            throwIfCancelled();
            fits.push(r);
            fitTargets.push(target);
            const r2 = typeof r.R2 === "number" ? ` R²=${r.R2.toFixed(4)}` : "";
            log[step.id] = fitLog(r, `fit${r2}${notes.map((n) => ` (${n})`).join("")}${leftOut}`);
            break;
          }
          const spec = fitSpecFromStepParams(step.params);
          let x: number[];
          let y: number[];
          let dy: number[] | null | undefined;
          let analysisRowsOf: number[] | undefined;
          let wnote = "";
          if (spec.yKey === undefined) {
            // Legacy {model}-only step (pre-#6 templates): fit time vs values[0]
            // unweighted, deliberately — a saved template's outputs must not
            // change when replayed under the new channel-aware path.
            // A SIMS element is read through its own measured rows, never the rows filled between them (lib/measuredRows).
            const cut = measuredViewPositions(ds.data, analysisRowIds(ds), [null, 0]);
            if (cut.refusal) throw new Error(cut.refusal);
            const at = cut.positions ?? d.time.map((_t, i) => i);
            x = at.map((i) => d.time[i]);
            y = at.map((i) => d.values[i][0]);
          } else {
            // Reproduce the recorded channels + weighting over the TARGET's
            // analysis rows. analysisData(ds) already honors the TARGET's
            // exclusion∪filter — the correct semantics for cross-dataset batch
            // replay (source row indices would be meaningless on another file).
            // Same live-fallback + unweighted-on-missing-column semantics as the
            // recalc-graph recompute (store.recalc, fitDataForSpec).
            const st = store();
            const sel = fitDataForSpec(ds, spec, st.xKey, st.yKeys, st.seriesOrder);
            if (!sel || sel.x.length === 0) {
              throw new Error(fitReplayRefusal(ds, spec) ?? (spec.rowIds !== undefined ? FIT_SUBSET_MISMATCH : "no data to fit"));
            }
            x = sel.x;
            y = sel.y;
            dy = sel.dy;
            analysisRowsOf = sel.analysisRows;
            if (spec.weight && spec.weight.mode !== "none" && sel.dy === null) {
              // Weighting was recorded but the target's error column can't
              // resolve; fit unweighted and SAY SO — folder batches need it.
              wnote = ` (${dyForFit(ds, sel.yKey, spec.weight).issue ?? "weight column missing"})`;
            }
          }
          const pairs = dropGapRows(x, y);
          if (pairs.x.length === 0) throw new Error("no finite X/Y pairs are available to fit");
          const tooFew = spec.yKey === undefined ? null : fitReplayRefusal(ds, spec, pairs.x.length);
          if (tooFew) throw new Error(tooFew);
          const finiteDy = dy ? pairs.keep.map((i) => dy![i]!) : undefined;
          // A smeared small-angle step smears again by its recorded column on THIS worksheet, or the step fails.
          const { replayResolution } = await import("../../../lib/fitResolution");
          const smear = replayResolution(ds, spec, pairs.keep.map((i) => analysisRowsOf?.[i] ?? i));
          const gapNote = pairs.complete ? "" : ` (${pairs.n - pairs.keep.length} gap rows excluded)`;
          const request = {
            model: spec.model, x: pairs.x, y: pairs.y,
            ...smear,
            ...(finiteDy ? weightRequestFields(spec.weight, finiteDy) : {}),
            // The recorded starts / bounds / holds, sent as the interactive
            // Curve Fit sent them (useCurveFit), so this run and the exported
            // script fit the same thing (tests/test_pipeline_fit_parity.py).
            ...(spec.p0
              ? { p0: await replayStarts(spec, pairs.x, pairs.y), lower: spec.lower, upper: spec.upper, ...(spec.fixed ? { fixed: spec.fixed } : {}), ...(spec.constraints ? { constraints: spec.constraints } : {}) }
              : {}),
            // A step recorded under the old statistics replays under them.
            ...statsVersionField(spec),
          };
          const r = signal ? await fitModel(request, signal) : await fitModel(request);
          throwIfCancelled();
          fits.push(r);
          fitTargets.push(target);
          const r2 = typeof r.R2 === "number" ? ` R²=${r.R2.toFixed(4)}` : "";
          const outside = (await import("../../../lib/fitWindowNote")).fitWindowNote(ds, spec);
          log[step.id] = fitLog(r, `fit${r2}${wnote}${gapNote}${leftOut}`);
          if (outside) log[step.id] = { status: "warn", note: `${log[step.id].note} - ${outside}` };
          break;
        }
        case "transform": {
          // Lazy: only a pipeline that recorded a transform pays for it.
          const { replayTransform } = await import("../../../lib/transformReplay");
          // Position fallback is valid only while this run still addresses
          // the Recipe Library's explicitly conformed input. A later signal
          // step must bind strictly against the output of the transform that
          // preceded it, whose schema was never conformed by the Library.
          const out = await replayTransform(
            store,
            step.params,
            target,
            produced,
            signal,
            target === targetId ? options : undefined,
          );
          target = out.id;
          // Finding #3: EVERY dataset any step created, cumulative (a
          // split's children, not just the one `target` continues on) — an
          // in-place op (promote/metaclean) reports `outputs: []`, so it
          // contributes nothing here, matching "no new dataset" for those.
          created.push(...out.outputs.map((o) => o.id));
          // Finding #7: REPLACED (not accumulated) — the outputs of THIS
          // step, so a later step's own outputs supersede an earlier step's
          // now-intermediate ones (a chain's stack → transpose must not
          // leave stack's output looking "final" too). An in-place op
          // creates nothing new; `target` itself (unchanged by this step)
          // is still the run's current output.
          lastOutputs = out.outputs.length ? out.outputs.map((o) => o.id) : [target];
          throwIfCancelled();
          const n = out.warnings.length;
          log[step.id] = {
            // Finding #4: a metaclean replay whose rules were all refused
            // logs "warn" (naming the refusal in `note`), not "ok" — the
            // batch log should point at this step, not read as a clean pass.
            status: out.refused ? "warn" : "ok",
            note: out.note ?? `created "${out.name}"${n ? ` (${n} warning${n === 1 ? "" : "s"}: ${out.warnings.map((w) => w.text).join(" ")})` : ""}`,
          };
          break;
        }
        default:
          log[step.id] = {
            status: "skipped",
            note: step.kind === "import" ? "input slot" : "ui step",
          };
      }
    } catch (e) {
      if (signal?.aborted) throw new PipelineCancelledError(created);
      log[step.id] = {
        status: "failed",
        note: e instanceof Error ? e.message : "error",
      };
      if (step.kind === "transform" || options?.stopOnFailure) {
        blockedBy = `${step.label} failed`;
        blocker = step.kind === "transform" ? "transform" : "step";
      }
    }
    onProgress?.({ ...log });
  }
  return { log, fits, fitTargets, target, created, lastOutputs };
}
