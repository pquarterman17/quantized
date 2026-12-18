// Curve Fit — Global fit weighting. Each series is weighted by its OWN bound Y
// uncertainty (Origin "Instrumental") by default, exactly as a single fit is;
// "None" runs it unweighted. Pure helpers (no React, no store).
//
// Mixing weighted and unweighted residuals in one joint fit has no common
// variance scale, so the fit is weighted only when EVERY series has a usable
// error column; otherwise it runs unweighted and the line says which series
// stopped it ("unweighted: decB has no error column").

import { defaultErrKeys } from "../../../lib/errorbars";
import { effectiveErrKeys } from "../../../lib/errorRoles";
import { dyForFit } from "../../../lib/fitweights";
import type { Dataset } from "../../../lib/types";

export type GlobalWeightChoice = "yerr" | "none";

/** The Y uncertainty column bound to `yKey` of `ds`: the live plot's pick on the active dataset, the dataset's own
 *  roles / designations on another one. Undefined = none bound. */
export function memberErrKey(
  ds: Dataset | undefined,
  yKey: number,
  isActive: boolean,
  liveErrKeys: Readonly<Record<number, number>>,
): number | undefined {
  if (!ds) return undefined;
  if (isActive) return liveErrKeys[yKey];
  return effectiveErrKeys(defaultErrKeys(ds.data, ds.columnDesignations), ds.errorRoles)[yKey];
}

export interface WeightItem {
  label: string;
  /** Name of the bound error column; undefined = none. */
  errName: string | undefined;
  /** Why the bound column cannot be used (non-positive or invalid values). */
  issue?: string;
}

export interface WeightingLine {
  weighted: boolean;
  text: string;
}

/** The one-line statement of how a global fit is (or would be) weighted. */
export function weightingLine(choice: GlobalWeightChoice, scaleErrors: boolean, items: readonly WeightItem[]): WeightingLine {
  const bound = items.filter((i) => i.errName !== undefined);
  if (choice === "none")
    return { weighted: false, text: bound.length > 0 ? "Unweighted: None is selected, so the bound uncertainty is not used." : "Unweighted: no series has an error column." };
  const missing = items.filter((i) => i.errName === undefined).map((i) => i.label);
  if (bound.length === 0) return { weighted: false, text: "Unweighted: no series has an error column." };
  if (missing.length > 0)
    return { weighted: false, text: `Unweighted: ${missing.join(", ")} ${missing.length === 1 ? "has" : "have"} no error column.` };
  const bad = items.find((i) => i.issue);
  if (bad) return { weighted: false, text: `Unweighted: ${bad.label}: ${bad.issue}.` };
  const names = items.map((i) => `${i.label}: ${i.errName}`).join(", ");
  return { weighted: true, text: `Weighted by each series' own error column (${names}); errors ${scaleErrors ? "scaled by √(reduced χ²)" : "absolute (not scaled)"}.` };
}

export interface WeightMember {
  label: string;
  ds: Dataset;
  yKey: number;
  errKey: number | undefined;
  /** The analysis-row index of each fitted point (gap rows dropped). */
  keep: readonly number[];
}

export interface GlobalWeightPlan extends WeightingLine {
  /** Per series, the 1-sigma errors of its fitted points; null = the fit runs unweighted. */
  dy: number[][] | null;
}

/** Resolve the weighting of a run over the fitted `members` (the same rows the fit sends). */
export function planGlobalWeighting(choice: GlobalWeightChoice, scaleErrors: boolean, members: readonly WeightMember[]): GlobalWeightPlan {
  const dys: (number[] | null)[] = [];
  const items = members.map((m): WeightItem => {
    const name = m.errKey === undefined ? undefined : m.ds.data.labels[m.errKey];
    if (choice === "none" || m.errKey === undefined) {
      dys.push(null);
      return { label: m.label, errName: name };
    }
    const { dy, issue } = dyForFit(m.ds, m.yKey, { mode: "yerr", errKey: m.errKey }, m.keep);
    dys.push(dy ? m.keep.map((i) => dy[i]!) : null);
    return { label: m.label, errName: name ?? `column ${m.errKey + 1}`, ...(issue ? { issue: issue.replace(/ — fitting unweighted$/, "") } : {}) };
  });
  const line = weightingLine(choice, scaleErrors, items);
  return { ...line, dy: line.weighted ? (dys as number[][]) : null };
}
