// Shared plotted-channel -> fit-input bridge. Curve fitting must consume the
// same primary X/Y pair the Stage shows, after row exclusions and filters.
// Also the provenance bridge (audit P1 #3): `fitSpecFrom` records the fit's
// recipe and `fitDataForSpec` reproduces it on recompute.
//
// SCOPE (narrowed 2026-10-11): this file owns subset selection and saved-fit
// replay. The eager quick-fit encoder lives in tiny `fitStepParams.ts`, while
// recomputation loads this module only after the user starts recalculation.
// The plotted-channel column helpers (`fullPlottedX`/`plottedYKey`) and the
// fit-recipe builder (`fitSpecFrom` + its `finiteRange`/`activeCorrectionNames`
// helpers) now live in `lib/fitselectionActions.ts`, reached only from the
// interactive fit workshops (curve fit, baseline, peaks, peak wizard, mag
// tools) — all already lazy `workshops/` panels. See that file's own header
// for the verified-no-eager-consumer rationale.

import { effectiveDesignations } from "./columnmeta";
import { ownXKey } from "./perSeriesX";
import { dropGapRows } from "./api/finitePairs";
import { dyForFit } from "./fitweights";
import { effectiveChannels } from "./plotdata";
import { analysisData } from "./rowstate";
import { analysisSeries, resolveAnalysisInputs, ROW_POLICY, type AnalysisInputRefusal } from "./analysisInputs";
import { fitRowXFingerprint } from "./fitRowFingerprint";
import { fitRowIdentities, fitRowIdentityFingerprint } from "./fitRowIdentity";
import type { AnalysisSelectionItem } from "./analysisSelection";
import { analysisCurveRowsGate } from "./curveRowsGate";
import type { Dataset, FitSpec } from "./types";
import { liveCurveRows } from "../store/curveRowsLive";

/** What a fit does with the rows the focused plot gives its curve (lib/curveRows.ts): `"refuse"` (the default: a fit that does not
 *  read `sourceRows` cannot lay its result on a limited curve's rows), `"read"` (a fit that does: it fits exactly the rows drawn and
 *  records them), `"none"` (the replay of a recorded fit: its recorded rows, never the live plot's). */
export type FitCurveRows = "refuse" | "read" | "none";
export { fitStepParams } from "./fitStepParams";
// Replay-only request helpers, re-exported so the eager recompute runner
// (store/recalcFits.ts) reaches them through the ONE dynamic import it
// already makes for this module instead of paying for two more.
export { statsVersionField } from "./fitStatsVersion";
export { weightRequestFields } from "./fitweights";

export const FIT_SUBSET_MISMATCH = "saved row subset no longer matches the worksheet";

export interface FitSelection {
  x: number[];
  y: number[];
  yKey: number;
  /** The X column `x` was read from -- the Y's own X (`ownXKey`; null = the
   *  time column). With `yKey`, the binding an overlay of this fit records. */
  xKey: number | null;
  /** Positions in analysisData(dataset) retained by an explicit row/range
   * selection. Absent for the historical full-analysis-view path. */
  analysisRows?: number[];
  /** Original worksheet row ids corresponding to x/y. */
  sourceRows?: number[];
  /** Raw worksheet length that gives positional sourceRows their meaning. */
  sourceRowCount?: number;
  /** 1-sigma errors for the recorded weighting (recompute path only); null/
   *  absent = unweighted. Only `fitDataForSpec` populates it — the interactive
   *  hook resolves weighting from the live UI state instead. */
  dy?: number[] | null;
}

/** Why channel `yKey` cannot be a fit's Y, or null (I3, lib/overlayPlacement):
 *  an X-designated column is an axis, not a curve. Plotted explicitly as a Y it
 *  has no X of its own (`ownXKey` would hand back the plot's X), the reopen gate
 *  (lib/fitDrawBinding) could never draw its fit, and a FitSpec naming it as
 *  the fitted Y would falsify provenance -- so it is refused, never recorded. */
export function fitYRefusal(
  dataset: Pick<Dataset, "data" | "columnDesignations">,
  yKey: number,
): string | null {
  if (effectiveDesignations(dataset.data, dataset.columnDesignations)[yKey] !== "X") return null;
  const label = dataset.data.labels[yKey] ?? `Channel ${yKey + 1}`;
  return `${label} is an X column, so it cannot be fitted as a Y; fit a Y column, or set ${label} as Y first`;
}

/** Why no fit input was produced: the resolver's own refusal codes
 *  (lib/analysisInputs), or "y-is-x" for `fitYRefusal`. */
export type FitInputRefusalCode = AnalysisInputRefusal | "y-is-x";

export type FitInputs =
  | { ok: true; fit: FitSelection }
  | { ok: false; code: FitInputRefusalCode; reason: string };

/** The primary plotted channel and ITS OWN X (a Y that belongs to a secondary X
 *  column -- T1,R1,T2,R2 -- is fitted against that X, as the plot draws it,
 *  lib/perSeriesX.ts). Channel identity only: no rows are read, so a lazy
 *  preview or an empty row set does not change the answer. `yKey` undefined =
 *  nothing is plotted; `refusal` = the plotted Y is an X column (I3: never
 *  record an X column as Y). */
export function fitChannelOf(
  dataset: Dataset,
  xKey: number | null,
  yKeys: number[] | null,
  seriesOrder: number[] | null,
): { yKey: number | undefined; xKey: number | null; refusal: string | null } {
  const yKey = effectiveChannels(dataset.data, yKeys, xKey, dataset.channelRoles, seriesOrder)[0];
  const refusal = yKey === undefined ? null : fitYRefusal(dataset, yKey);
  return { yKey, xKey: yKey === undefined || refusal ? xKey : ownXKey(dataset, xKey, yKey), refusal };
}

/** The fit input for the primary plotted channel against its own X, decided by
 *  the shared resolver (`resolveAnalysisInputs`, ROW_POLICY.selection): the
 *  analysis view, then the subset's explicit rows and X range. The plotted
 *  channel choice (`effectiveChannels`, `ownXKey`) stays here; WHICH ROWS are
 *  read, and every refusal (a lazy preview, a deleted column, an empty or
 *  exhausted row set), is the resolver's. */
export function resolveFitInputs(
  dataset: Dataset | null | undefined,
  xKey: number | null,
  yKeys: number[] | null,
  seriesOrder: number[] | null,
  subset?: Pick<AnalysisSelectionItem, "rowIds" | "range" | "rowRange">,
  curveRows: FitCurveRows = "refuse",
): FitInputs {
  if (!dataset) return { ok: false, code: "no-dataset", reason: "No worksheet is selected." };
  const channel = fitChannelOf(dataset, xKey, yKeys, seriesOrder);
  if (channel.refusal) return { ok: false, code: "y-is-x", reason: channel.refusal };
  const { yKey, xKey: fitX } = channel;
  // A row range makes the input explicit too: the fit then records the exact
  // rows (`FitSpec.rowIds` + fingerprints), and a replay never reads the live range.
  const subsetExplicit = !!subset && (subset.rowIds !== null || subset.range !== null || (subset.rowRange ?? null) !== null);
  // The rows the plot draws for this curve (lib/curveRows.ts): a fit on a limited curve reads exactly those, and so is explicit.
  const live = curveRows === "none" ? null : liveCurveRows();
  const curve = analysisCurveRowsGate(live, dataset.id, yKey === undefined ? [] : [yKey], dataset.data.time.length);
  if (curve.refusal) return { ok: false, code: "no-rows", reason: curve.refusal };
  if (curve.span && curveRows === "refuse") return { ok: false, code: "no-rows", reason: `This fit cannot read a curve's own rows (${curve.span.label}): clear them in the curve's popup, or use Curve Fit` };
  const explicit = subsetExplicit || curve.span !== null;
  const inputs = resolveAnalysisInputs({
    datasets: [dataset],
    activeId: dataset.id,
    curveRows: curve.span ? live : null,
    selection: subsetExplicit
      ? {
        datasetId: dataset.id, xKey: fitX, yKeys: yKey === undefined ? [] : [yKey], errorBindings: [], errorKeys: {},
        factorKeys: [], rowIds: subset.rowIds, range: subset.range, rowRange: subset.rowRange ?? null, roi: null,
      }
      : null,
    xKey: fitX,
    yKeys: yKey === undefined ? [] : [yKey],
    policy: ROW_POLICY.selection,
    counts: false, // lean: this adapter runs in per-render memos and never prints the counts
  });
  if (!inputs.ok) return { ok: false, code: inputs.code, reason: inputs.reason };
  const { x, y } = analysisSeries(inputs);
  if (!explicit) return { ok: true, fit: { x, y, yKey: inputs.yKeys[0], xKey: fitX } };
  // Positions in analysisData(dataset): both row lists are ascending. The
  // resolver already holds the view's rows (no second droppedRows pass).
  const base = inputs.viewRowIds;
  const analysisRows: number[] = [];
  let at = 0;
  for (const row of inputs.rowIds) {
    while (base[at] < row) at++;
    analysisRows.push(at);
  }
  return {
    ok: true,
    fit: {
      x, y, yKey: inputs.yKeys[0], xKey: fitX, analysisRows, sourceRows: inputs.rowIds,
      sourceRowCount: dataset.data.time.length,
    },
  };
}

/** The refusal behind a null `selectedFitData` for the same inputs, or null
 *  when it was null only because no channel is plotted (callers then say their
 *  own "select a channel" line). A Y-is-X refusal (`fitYRefusal`) and the
 *  resolver's (lazy preview, deleted column, no rows left) are returned as is. */
export function fitSelectionRefusal(
  dataset: Dataset | null | undefined,
  xKey: number | null,
  yKeys: number[] | null,
  seriesOrder: number[] | null,
  subset?: Pick<AnalysisSelectionItem, "rowIds" | "range" | "rowRange">,
  curveRows: FitCurveRows = "refuse",
): string | null {
  const resolved = resolveFitInputs(dataset, xKey, yKeys, seriesOrder, subset, curveRows);
  if (resolved.ok || resolved.code === "no-dataset" || resolved.code === "no-response") return null;
  return resolved.reason;
}

/** Throw the refusal behind a null `selectedFitData`, if any: the run paths
 *  report it instead of returning silently. */
export function throwFitSelectionRefusal(...args: Parameters<typeof fitSelectionRefusal>): void {
  const why = fitSelectionRefusal(...args);
  if (why) throw new Error(why);
}

/** The fit input for the primary plotted channel against its own X, or null
 *  when there is none -- or when the shared resolver refuses (`resolveFitInputs`
 *  carries the reason; `fitSelectionRefusal` says it). Every caller reads rows
 *  through the resolver via this adapter. */
export function selectedFitData(
  dataset: Dataset | null | undefined,
  xKey: number | null,
  yKeys: number[] | null,
  seriesOrder: number[] | null,
  subset?: Pick<AnalysisSelectionItem, "rowIds" | "range" | "rowRange">,
  curveRows: FitCurveRows = "refuse",
): FitSelection | null {
  const resolved = resolveFitInputs(dataset, xKey, yKeys, seriesOrder, subset, curveRows);
  return resolved.ok ? resolved.fit : null;
}

// ── Pipeline fit-step params bridge (#6) ───────────────────────────────────
/** Fit inputs for a SAVED spec on recompute: reproduce the spec's recorded
 *  channels (provenance) over the current analysis rows (#50/#53). Legacy specs
 *  without channels — or a stored channel that no longer exists after a column
 *  change — fall back to the live plotted selection. */
export function fitDataForSpec(
  dataset: Dataset | null | undefined,
  spec: FitSpec,
  liveXKey: number | null,
  liveYKeys: number[] | null,
  liveSeriesOrder: number[] | null,
): FitSelection | null {
  if (spec.xKey === undefined && spec.yKey === undefined) {
    return selectedFitData(dataset, liveXKey, liveYKeys, liveSeriesOrder, undefined, "none"); // a replay: the recorded rows, never the live plot's
  }
  const data = analysisData(dataset);
  if (!dataset || !data) return null;
  const width = data.labels.length;
  const yKey = spec.yKey ?? 0;
  if (yKey < 0 || yKey >= width) {
    return selectedFitData(dataset, liveXKey, liveYKeys, liveSeriesOrder, undefined, "none"); // a replay: the recorded rows, never the live plot's
  }
  const xKey = spec.xKey ?? null;
  const selected = selectedFitData(dataset, xKey, [yKey], null, {
    rowIds: spec.fitRange?.rowIds ?? spec.rowIds ?? null, // fitRange.rowIds is the one recorded field; older saves have only rowIds
    range: spec.range ? { lo: spec.range[0], hi: spec.range[1], source: "manual" } : null,
  }, "none");
  if (!selected) return null;
  // Explicit row subsets use worksheet positions. Refuse replay unless the
  // source length, finite count, and ordered X digest still identify the same
  // observations; sorting and delete-plus-append can preserve row count while
  // silently moving every positional id.
  if (spec.rowIds !== undefined) {
    if (spec.sourceRowCount === undefined || spec.sourceRowCount !== dataset.data.time.length) return null;
    const finite = dropGapRows(selected.x, selected.y);
    if (spec.nPoints !== undefined && finite.x.length !== spec.nPoints) return null;
    if (spec.rowXFingerprint === undefined || fitRowXFingerprint(finite.x) !== spec.rowXFingerprint) return null;
    if (spec.rowIdentityFingerprint !== undefined) {
      const identities = fitRowIdentities(dataset.data.metadata, dataset.data.time.length);
      const rows = selected.sourceRows;
      if (!identities || !rows) return null;
      const selectedIdentities = finite.keep.map((index) => identities.get(rows[index])).filter((id): id is string => id !== undefined);
      if (selectedIdentities.length !== finite.keep.length ||
          fitRowIdentityFingerprint(selectedIdentities) !== spec.rowIdentityFingerprint) return null;
    }
  }
  if (!spec.weight) return selected;
  // Reproduce the recorded weighting over the same analysis rows (Sol audit);
  // a missing/invalid error column refits unweighted (dyForFit returns null).
  // σ is checked only over the rows the fit keeps, as in useCurveFit.
  const keep = dropGapRows(selected.x, selected.y).keep.map((index) => selected.analysisRows?.[index] ?? index);
  const resolved = dyForFit(dataset, yKey, spec.weight, keep).dy;
  return {
    ...selected,
    dy: resolved && selected.analysisRows ? selected.analysisRows.map((index) => resolved[index]) : resolved,
  };
}
