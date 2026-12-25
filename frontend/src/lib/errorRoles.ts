// The canonical error-column role contract (MAIN_PLAN #33, foundation for #36).
//
// What existed: `errKeys: Record<number, number>` — one error channel per value
// channel. That expresses exactly one shape, symmetric vertical Y error, which
// is why X error and asymmetric ± pairs were unreachable. This module is the
// model that covers every shape the plan names (X±, Y±, X+/X−, Y+/Y−), with
// `errKeys` derived from it so every existing consumer keeps working untouched.
//
// TWO RULES THIS ENCODES, both from the plan:
//
//  1. Names are SUGGESTED, never silently forced. `err`/`sigma`/`dR` and
//     friends are strong hints, but a column called `error` next to three Y
//     columns is genuinely ambiguous, and quietly binding it to the wrong one
//     produces a plot that is confidently wrong. So inference only proposes
//     where the pairing is unambiguous, and everything is overridable.
//  2. An error column stays INDEPENDENT of the values it describes. A binding
//     is a reference, never a rewrite — toggling or re-pairing error bars can
//     never mutate the underlying X/Y data.

import type { DataStruct, Dataset } from "./types";
import { classifyErrorLabel, classifyErrorLabelInLabels, type ErrorSide } from "./errorLabelClassify";
import { flatNorm } from "./errorLabelCandidates";
import { axisUncertaintyBindings } from "./errorAxisUncertainty";
import { spinErrorPairs } from "./errorSpinPairs";
import { compareUnits } from "./errorUnitEvidence";

export type { ErrorSide };
// Re-exported for callers that used to reach into this module for the
// single-string classifier -- the generation/ranking/selection now live in
// `errorLabelCandidates.ts` / `errorLabelClassify.ts` (see
// plans/ERROR_LABEL_CLASSIFIER_PLAN.md), but the signature is unchanged.
export { classifyErrorLabel };

export interface ErrorBinding {
  /** Channel index holding the error values. */
  channel: number;
  /** Channel the error describes; -1 means the dataset's x axis. */
  target: number;
  axis: "x" | "y";
  side: ErrorSide;
  /** Written by an Origin figure apply (lib/originCurveErrorRoles), not by the
   *  user: the next apply replaces it, and leaves unmarked bindings alone. */
  origin?: true;
}

/** Infer bindings from column LABELS ALONE, pairing each error column with
 *  the value column it describes.
 *
 *  PAIRING RULES, in order of confidence:
 *    1. Base-name match — `dR` binds to `R`, `M_err` to `M`. Unambiguous.
 *    2. An explicit `x` prefix binds to the x axis.
 *    3. Nearest PRECEDING value column — the instrument-file convention the
 *       Origin/reflectometry corpus already relies on.
 *  A column that matches none of these is left UNBOUND rather than guessed at:
 *  the plan's "never silently forced".
 *
 *  Label-only (no `.values` needed) so the SAME algorithm seeds the Import
 *  Wizard's error-role suggestions (P1.6) against a preview's resolved
 *  column names, before any DataStruct exists — `inferErrorBindings` below
 *  is a thin `data.labels` wrapper over this. */
export function inferErrorBindingsFromLabels(labels: readonly string[], delta = false): ErrorBinding[] {
  // The REAL, evidence-gated decision for every channel, computed once up
  // front (`classifyErrorLabelInLabels` only ever consults OTHER labels'
  // context-free `hasConfirmedCandidate`, never another label's `classified`
  // result, so this has no circular dependency). `isError` -- used below to
  // keep a channel that IS an error column from also being treated as
  // somebody else's target -- is the FINAL result, not the context-free
  // approximation: `dR` beside `R` is only confirmed via sibling evidence,
  // and still must not itself be eligible as a third column's target.
  // A bare `dx`/`dy` is as likely a displacement as an uncertainty, so it
  // binds only on request (`delta`: the explicit "Detect from names").
  const classified = labels.map((l, i) => {
    const c = classifyErrorLabelInLabels(labels, i);
    return c && !delta && c.axis && flatNorm(l) === "d" + c.axis ? null : c;
  });
  const spin = spinErrorPairs(labels); // `dR++` of `R++`, by exact name only
  const isError = classified.map((c, i) => c !== null || spin.has(i));
  const bindings: ErrorBinding[] = [];

  for (let ch = 0; ch < labels.length; ch++) {
    const paired = spin.get(ch);
    if (paired !== undefined) {
      if (paired >= 0) bindings.push({ channel: ch, target: paired, axis: "y", side: "both" });
      continue;
    }
    const info = classified[ch];
    if (!info) continue;

    // 1. base-name match against a NON-error column
    let target = -2;
    if (info.base) {
      const idx = labels.findIndex((l, i) => !isError[i] && flatNorm(l) === info.base);
      if (idx >= 0) target = idx;
    }
    // 2. explicit x prefix
    if (target === -2 && info.axis === "x") target = -1;
    // 3. nearest preceding value column
    if (target === -2) {
      for (let k = ch - 1; k >= 0; k--) {
        if (!isError[k]) {
          target = k;
          break;
        }
      }
    }
    if (target === -2) continue; // nothing defensible to bind to — leave it out

    bindings.push({
      channel: ch,
      target,
      axis: info.axis ?? (target === -1 ? "x" : "y"),
      side: info.side,
    });
  }
  // `sy` / `dy` / `sx` / `dx` straight after a value column (lib/errorAxisUncertainty.ts).
  const extra = axisUncertaintyBindings(labels, isError);
  if (extra.length) return [...bindings, ...extra.map((b) => ({ ...b, side: "both" as const }))].sort((a, b) => a.channel - b.channel);
  return bindings;
}

/** `inferErrorBindingsFromLabels` against a real DataStruct's `.labels`, minus
 *  every pairing whose UNITS contradict (`errorUnitEvidence.compareUnits`,
 *  e.g. `M_err (K)` beside `M (emu)`, or an `xerr` in K on an Oe x axis):
 *  FAIL CLOSED, the pair is never bound and never re-targeted. Units can only
 *  remove a pairing; a blank/unitless unit is neutral. Mirrors the Python
 *  `score_dataset_error_bindings` minus its blocked entries (parity:
 *  tests/fixtures/error_labels/unit_evidence_corpus.json `pairings`). */
export function inferErrorBindings(data: DataStruct, delta = false): ErrorBinding[] {
  const units = data.units ?? [];
  const xUnit = xUnitOf(data.metadata);
  return inferErrorBindingsFromLabels(data.labels ?? [], delta).filter(
    (b) => compareUnits(units[b.channel], b.target < 0 ? xUnit : units[b.target]) !== "mismatch",
  );
}

/** The recorded x-axis unit, as Python's `x_units.x_unit_of` resolves it: the
 *  first non-blank of `xUnit`/`x_column_unit`/`xColumnUnit`, top-level
 *  metadata first, then a nested `parser_specific`/`parserSpecific` blob. */
export function xUnitOf(meta: Record<string, unknown> | undefined): string {
  for (const src of [meta, meta?.parser_specific, meta?.parserSpecific]) {
    if (!src || typeof src !== "object") continue;
    for (const key of ["xUnit", "x_column_unit", "xColumnUnit"]) {
      const raw = (src as Record<string, unknown>)[key];
      if (typeof raw === "string" && raw.trim()) return raw.trim();
    }
  }
  return "";
}

/** The bindings a NEW figure starts from: the dataset's committed roles once
 *  determined (`[]` included -- "checked: none" is an answer, see
 *  `store/importErrorRoles.ts`), else the label inference above. The ONE
 *  resolver both creation paths share -- one-click Quick Plot
 *  (`lib/errorbars.ts`'s `errorRoleViewDefaults`) and the Quick Figure
 *  Builder's initial mapping -- so they can never pair a column differently. */
export function figureSeedErrorBindings(dataset: Pick<Dataset, "data" | "errorRoles">): ErrorBinding[] {
  return dataset.errorRoles ? [...dataset.errorRoles] : inferErrorBindings(dataset.data);
}

/** Back-compat projection: the legacy `errKeys` map (value channel → error
 *  channel) that the existing error-bar plugin and fit weighting consume.
 *
 *  Only SYMMETRIC Y bindings project — that is all the legacy shape can carry,
 *  and silently collapsing an asymmetric pair into it would draw whiskers that
 *  misstate the data in one direction. */
export function errKeysFromBindings(bindings: readonly ErrorBinding[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const b of bindings) {
    if (b.axis === "y" && b.side === "both" && b.target >= 0) out[b.target] = b.channel;
  }
  return out;
}

/** The asymmetric pair for a target channel on one axis, if both halves exist.
 *  Returns null unless BOTH sides are present — half a pair is not an
 *  asymmetric error bar, and drawing it as one would invent the other side. */
export function asymmetricPair(
  bindings: readonly ErrorBinding[],
  target: number,
  axis: "x" | "y",
): { plus: number; minus: number } | null {
  const plus = bindings.find((b) => b.target === target && b.axis === axis && b.side === "+");
  const minus = bindings.find((b) => b.target === target && b.axis === axis && b.side === "-");
  return plus && minus ? { plus: plus.channel, minus: minus.channel } : null;
}

/** The asymmetric error slots that have only one half assigned.
 *
 * Rendering intentionally ignores these (see `asymmetricPair`), but the
 * mapping UI needs to explain why a column the user assigned does not show
 * up in the preview. Keep this alongside the canonical binding helpers so
 * every builder/editor uses the same pairing semantics.
 */
export interface IncompleteAsymmetricPair {
  target: number;
  axis: "x" | "y";
  plus: number | null;
  minus: number | null;
}

export function incompleteAsymmetricPairs(
  bindings: readonly ErrorBinding[],
): IncompleteAsymmetricPair[] {
  const groups = new Map<string, IncompleteAsymmetricPair>();
  for (const binding of bindings) {
    if (binding.side === "both") continue;
    const key = `${binding.axis}:${binding.target}`;
    const pair = groups.get(key) ?? { target: binding.target, axis: binding.axis, plus: null, minus: null };
    if (binding.side === "+") pair.plus ??= binding.channel;
    else pair.minus ??= binding.channel;
    groups.set(key, pair);
  }
  return [...groups.values()].filter((pair) => pair.plus === null || pair.minus === null);
}

/** The symmetric binding for a target on one axis, if any. */
export function symmetricBinding(
  bindings: readonly ErrorBinding[],
  target: number,
  axis: "x" | "y",
): number | null {
  const b = bindings.find((x) => x.target === target && x.axis === axis && x.side === "both");
  return b ? b.channel : null;
}

/** The symmetric-Y error column drawn for series `target`: the legacy
 *  `errKeys` pick, else the dataset's role binding (the Error columns card's
 *  answer). ONE rule for every reader, so no card or fit disagrees with the
 *  plot about whether a series has error bars. */
export function effectiveYError(
  errKeys: Readonly<Record<number, number>>,
  roles: readonly ErrorBinding[] | undefined,
  target: number,
): number | null {
  return errKeys[target] ?? symmetricBinding(roles ?? [], target, "y");
}

/** `errKeys` widened with the dataset's symmetric-Y role bindings (a legacy
 *  pick wins) -- the map every analysis reader should use instead of the
 *  live `errKeys` alone, which misses a column bound only via roles. */
export function effectiveErrKeys(
  errKeys: Readonly<Record<number, number>>,
  roles: readonly ErrorBinding[] | undefined,
): Record<number, number> {
  return roles?.length ? { ...errKeysFromBindings(roles), ...errKeys } : errKeys;
}

/** Does this binding set contain anything the legacy `errKeys` shape (value
 *  channel -> symmetric-Y error channel) cannot express -- an X-error, or an
 *  asymmetric (`+`/`-`) half? (plan G4) This is the activation predicate for
 *  treating a FigureDocument's own `bindings.errors` as authoritative over
 *  `Dataset.errorRoles` when rendering: a document whose errors are entirely
 *  legacy-expressible (y/both) is indistinguishable from what `errKeys`
 *  already carries.
 *
 *  CORRECTED 2026-09-09: this used to claim ordinary windows "never flip to
 *  the document-authoritative path" because their documents only derive
 *  errors FROM `errKeys`. That is not true — `createPlotWindowDocument`
 *  seeds a fresh document's `bindings.errors` straight from
 *  `dataset.errorRoles`, so a parser-declared rich binding (an X error from
 *  `DataStruct.metadata["error_roles"]`, e.g. NCNR reductus `.refl`) makes an
 *  ordinary window's document rich the moment it is created, with no Quick
 *  Figure / Graph Builder involvement. Acting on the old claim is what let an
 *  Inspector edit silently fail to reach an open plot. What IS true: dataset
 *  roles and every bound window's document errors are kept in sync by the
 *  single write chokepoint in `store/importErrorRoles.ts`. */
export function hasRichErrorBindings(errors: readonly ErrorBinding[] | undefined): boolean {
  return !!errors?.some((binding) => binding.axis === "x" || binding.side !== "both");
}

// The binding validator and the declared-binding test live in ./errorRolesSanitize.ts
// (bundle diet slice 32), re-exported so every importer is unchanged.
export * from "./errorRolesSanitize";
