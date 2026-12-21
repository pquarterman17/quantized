// Peak analyzer batch — the CLIENT half of "run a saved recipe over many
// datasets" (audit P2.4 slice 4).
//
// THE SPLIT. The recipe's range cut, baseline, peak find and parameter-table
// seeding already exist as the wizard's code: baseline and find are backend
// calls (./recipeSteps), the table is `buildSetup` (./peakModelParams —
// re-seeded from the data + every stored edit on top, lib/peakRecipeFit.ts).
// Re-implementing the seeding in Python would give two definitions of what a
// recipe means that could drift apart. So the client PREPARES one fit problem
// per dataset with exactly the wizard's code (the dataset's row here is what
// the wizard would fit on it), and the backend job (calc/peak_model_batch.py)
// FITS them — the long part — with cancel, progress and per-item isolation.
// Preparation is quick (two short requests per dataset); a dataset that
// cannot be prepared is an error row from here, never a dead batch.
//
// CHANNELS. The batch fits the X/Y columns the wizard fits on the active
// dataset (its plotted X + primary Y), matched in every other dataset BY
// COLUMN NAME (same-instrument files share names, not necessarily
// positions). A dataset without that column is an error row naming it —
// never a guess at another column (the repo's fail-closed rule).
//
// WEIGHTS. Each dataset's fit sends `y_err` from ITS OWN designated error
// column for the fitted Y (`batchErrKeys`), through the single model fit's
// `segmentYErr`, so the rules match: none designated, or a zero/invalid
// sigma, fits that dataset unweighted.

import { bindChannels, bindX } from "../../../lib/channelBind";
import type { MatchBy } from "../../../lib/columnMatch";
import { ownXChannels, type OwnXChannels } from "../../../lib/ownXChannels";
import { dropGapRows } from "../../../lib/api/finitePairs";
import type { PeakBatchItem } from "../../../lib/api/peakBatch";
import { errorRoleViewDefaults } from "../../../lib/errorbars";
import { cutRange, subtractBaseline, type PeakRecipe } from "../../../lib/peakwizard";
import type { InputX } from "../../../lib/resultInputsRecord";
import { sliceDataStruct } from "../../../lib/datasetsplit";
import { measuredViewPositions } from "../../../lib/measuredRows";
import { analysisData, analysisRowIds } from "../../../lib/rowstate";
import { recipeSubsetBatchBlock, recipeWindow } from "../../../lib/peakRecipeRange";
import type { Dataset } from "../../../lib/types";
import { segmentYErr } from "./modelFitWeights";
import { setupProblems } from "./modelSetupChecks";
import { buildSetup, modelFitBody } from "./peakModelParams";
import { resolvePeakDirection } from "../../../lib/peakDirection";
import { findSourceOf } from "./findSource";
import { fitsWindowsOnly } from "./peakFitWindowRule";
import { recipeBaseline, recipeFindAll } from "./recipeSteps";
import { wholeSheetRowsRefusal } from "../../../lib/curveRowsGate";

/** The backend's per-fit caps (src/quantized/routes/peaks.py). */
export const BATCH_MAX_PEAKS = 50;
export const BATCH_MAX_POINTS = 100_000;
/** The batch route's caps (src/quantized/routes/peaks_batch.py): items, and
 *  points summed over every item — enforced HERE before submit, so a large
 *  pick is never an all-or-nothing 422 (`applyPointBudget`). */
export const BATCH_MAX_DATASETS = 200;
export const BATCH_MAX_TOTAL_POINTS = 2_000_000;
/** Each fit's budget (the route's default, sent explicitly). */
export const BATCH_ITEM_DEADLINE_S = 10;
/** Datasets prepared at once: enough to hide request latency, few enough not
 *  to flood the server (each is a baseline + find request). */
export const BATCH_PREP_CONCURRENCY = 4;

/** The batch's total budget: every fit may use its whole per-fit budget, plus
 *  30 s of slack, capped at the route's 30 min. Scaling with the item count
 *  keeps a small batch from holding one of the job queue's two workers for
 *  half an hour; a fit that hits its own 10 s budget stops unconverged (a
 *  row saying so), so n x 10 s bounds the honest work. */
export function batchTotalDeadline(nItems: number): number {
  return Math.min(1800, nItems * BATCH_ITEM_DEADLINE_S + 30);
}

/** Run `fn` over `inputs` with at most `limit` in flight; results keep the
 *  INPUT order whatever order they finish in. Once `stop()` is true no new
 *  input starts (those slots stay undefined). `fn` must not reject. */
export async function mapPool<T, R>(
  inputs: readonly T[],
  limit: number,
  fn: (v: T, i: number) => Promise<R>,
  stop: () => boolean = () => false,
): Promise<(R | undefined)[]> {
  const out: (R | undefined)[] = new Array<R | undefined>(inputs.length).fill(undefined);
  let next = 0;
  const worker = async () => {
    while (next < inputs.length && !stop()) {
      const i = next++;
      out[i] = await fn(inputs[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, inputs.length)) }, worker));
  return out;
}

/** Walk the prepared items in order, keeping each while the running total
 *  of points stays within `cap`; an item that would push it past becomes a
 *  "not run" outcome saying why and what to do (a smaller later one may
 *  still fit). The route would otherwise 422 the whole batch. */
export function applyPointBudget(prepared: readonly PreparedItem[], cap: number): PreparedItem[] {
  let total = 0;
  return prepared.map((p): PreparedItem => {
    if (!p.ok) return p;
    const n = p.item.x.length;
    if (total + n > cap) {
      return {
        ok: false, notRun: true,
        error: `not fitted: the batch's ${cap}-point limit was reached — pick fewer datasets, or run the rest as another batch`,
      };
    }
    total += n;
    return p;
  });
}

/** Which columns the batch fits: names (null x = the row index/time axis)
 *  plus the active dataset's indices (the Y's OWN X), preferred while the name
 *  still matches. `batchChannels` is the wizard's X/Y on the active dataset. */
export type BatchChannels = OwnXChannels;
export { ownXChannels as batchChannels };

/** The X column `batchSegment` reads in `ds` (resolved by name): null = the time axis,
 *  undefined when the channel cannot be found (no range recorded). */
export function batchXKey(ds: Dataset, ch: BatchChannels, matchBy: MatchBy = "name"): InputX {
  if (ch.xLabel === null) return null;
  const data = analysisData(ds);
  const b = data ? bindX(data, ds.id, ch, matchBy) : null;
  return !b || "refusal" in b || b.xi === null ? undefined : b.xi;
}

export interface BatchSegment {
  x: number[];
  y: number[];
  gapCount: number;
  /** The Y column's index in this dataset. */
  yIndex: number;
  /** The analysis-view row of each segment point (how `dyForFit` indexes). */
  kept: number[];
  /** What was not compared (channels recorded without units), said on the row. */
  notes: string[];
}

/** `ds`'s own Y-error pairings (channel -> its error column): the live view's
 *  `errKeys` for the active dataset (what the curve fit and the single model
 *  fit read), else the ones stored on the dataset — its error roles, Origin
 *  designations and parser hints (`errorRoleViewDefaults`). */
export function batchErrKeys(
  ds: Dataset,
  activeId: string | null,
  liveErrKeys: Readonly<Record<number, number>>,
): Readonly<Record<number, number>> {
  return ds.id === activeId ? liveErrKeys : errorRoleViewDefaults(ds).errKeys;
}

/** `ds`'s analysis rows (exclusions and filters honoured) on the batch
 *  channels, range-cut and gap-free — the wizard's working segment. Throws
 *  an Error saying why when there is none. */
export function batchSegment(ds: Dataset, ch: BatchChannels, range: PeakRecipe["range"], matchBy: MatchBy = "name"): BatchSegment {
  const data = analysisData(ds);
  if (!data) throw new Error("no data");
  const bound = bindChannels(data, ds.id, ch, matchBy); // name (or position) AND unit, like every multi-sheet path
  if ("refusal" in bound) throw new Error(bound.refusal);
  const { yi } = bound;
  const limited = wholeSheetRowsRefusal(ds.id, yi, ds.data.time.length); // the plot's own limited curve (lib/curveRows.ts)
  if (limited) throw new Error(limited);
  const measured = measuredViewPositions(ds.data, analysisRowIds(ds), [bound.xi, yi]); // a SIMS element: its own measured rows only
  if (measured.refusal) throw new Error(measured.refusal);
  const read = measured.positions ? sliceDataStruct(data, measured.positions) : data;
  let x = read.time;
  if (bound.xi !== null) {
    const xi = bound.xi;
    x = read.values.map((row) => row[xi]);
  }
  const y = read.values.map((row) => row[yi]);
  const cut = cutRange(x, y, range.lo, range.hi);
  const pairs = dropGapRows(cut.x, cut.y);
  if (pairs.x.length === 0) throw new Error("no finite X/Y pairs in the recipe's range");
  if (pairs.x.length > BATCH_MAX_POINTS) {
    throw new Error(`${pairs.x.length} points in range; the fit takes at most ${BATCH_MAX_POINTS}`);
  }
  return {
    x: pairs.x, y: pairs.y, gapCount: pairs.n - pairs.keep.length,
    yIndex: yi, kept: pairs.keep.map((i) => measured.positions ? measured.positions[cut.kept[i]!]! : cut.kept[i]!), notes: bound.notes,
  };
}

/** Why this recipe cannot run as a batch at all, or null. */
export function recipeBatchBlock(recipe: PeakRecipe): string | null {
  return recipeSubsetBatchBlock(recipe) ?? (recipe.fit.engine === "classic"
    ? `recipe "${recipe.name}" uses the Classic engine; the batch runs the mixed-shape model engine (the one that reports uncertainties) — switch the recipe to the model engine in step 3 and save it again`
    : null);
}

export type PreparedItem =
  | { ok: true; item: Omit<PeakBatchItem, "id">; nPeaks: number; notes: string[] }
  | { ok: false; error: string; notRun?: true };

/** One dataset's fit problem, prepared exactly as the wizard would on it:
 *  segment -> baseline -> find -> table (seed + the recipe's edits) -> body.
 *  Never throws: a dataset that cannot be prepared returns the reason.
 *  `errKeys` is THIS dataset's error pairing (`batchErrKeys`); absent = unweighted. */
export async function prepareBatchItem(
  ds: Dataset,
  recipe: PeakRecipe,
  ch: BatchChannels,
  errKeys: Readonly<Record<number, number>> = {},
  matchBy: MatchBy = "name",
): Promise<PreparedItem> {
  try {
    const seg = batchSegment(ds, ch, recipeWindow(recipe), matchBy); // the fit range narrowed by the saved subset's X range
    // Each dataset's own Y column decides which way its peaks point (a transmittance is searched for dips).
    const dir = resolvePeakDirection(recipe.find.point, ds.data, seg.yIndex).direction;
    const baseline = await recipeBaseline(seg.x, seg.y, recipe.baseline, dir);
    const workingY = baseline ? subtractBaseline(seg.y, baseline) : seg.y;
    const { peaks: found, rest, setAside } = await recipeFindAll(seg.x, workingY, recipe.find, findSourceOf(ds, seg.yIndex));
    if (found.length === 0) {
      return { ok: false, error: `no peaks found (SNR threshold ${recipe.find.snr_threshold})` };
    }
    if (found.length > BATCH_MAX_PEAKS) {
      return { ok: false, error: `${found.length} peaks found; the model fit takes at most ${BATCH_MAX_PEAKS}` };
    }
    const peaks = found.map(({ center, height, bg, fwhm }) => ({ center, height, bg, fwhm }));
    const setup = buildSetup(peaks, recipe.fit, recipe.model, seg.x, workingY, dir);
    const problems = setupProblems(setup);
    if (problems.length > 0) return { ok: false, error: `parameter table: ${problems[0]}` };
    const notes = [...seg.notes, ...(seg.gapCount > 0 ? [`${seg.gapCount} gap rows in range were excluded`] : [])];
    if (rest.length > 0) notes.push(`${peaks.length} of ${peaks.length + rest.length} found peaks fitted`);
    const yErr = segmentYErr(ds, seg.yIndex, errKeys[seg.yIndex], seg.kept);
    return { ok: true, item: modelFitBody(setup, seg.x, workingY, yErr, fitsWindowsOnly(rest.length, setAside) ? peaks : undefined), nPeaks: peaks.length, notes };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "could not prepare this dataset" };
  }
}
