// A categorical channel stores level CODES (0, 1, 2 ... into `cat_levels`), not
// numbers. Sent as they are, a text outcome "dead" / "alive" became a 0/1 column
// whose direction was the level order, and a three-level predictor became an
// ordinal covariate. Outcomes and predictors of the statistical tests read a
// categorical channel through here: numeric-looking levels give their numbers,
// and what cannot be read unambiguously is refused.

import { categoricalLevels } from "./categorical";
import type { DataStruct } from "./types";

export type CodedColumn = { ok: true; values: number[]; note: string } | { ok: false; error: string };

function numericLevels(data: DataStruct, col: number): { levels: string[]; numbers: number[] | null } | null {
  const levels = col < 0 ? null : categoricalLevels(data, col);
  if (!levels) return null;
  const numbers = levels.map((l) => (l.trim() === "" ? NaN : Number(l)));
  return { levels, numbers: numbers.every(Number.isFinite) ? numbers : null };
}

/** An outcome / event / censor column (must end up 0/1; the caller checks that). */
export function outcomeColumn(data: DataStruct, col: number, codes: number[], name: string): CodedColumn {
  const cat = numericLevels(data, col);
  if (!cat) return { ok: true, values: codes, note: "" };
  if (cat.numbers) return { ok: true, values: codes.map((c) => cat.numbers![c] ?? NaN), note: "" };
  return {
    ok: false,
    error: `${name} is a text column (${cat.levels.slice(0, 4).join(", ")}); which level means 1 is not known. Recode it to 0/1 first.`,
  };
}

/** A numeric predictor / score. A two-level text column is a 0/1 indicator whose
 *  coding is named in `note`; more text levels have no numeric order: refused. */
export function predictorColumn(data: DataStruct, col: number, codes: number[], name: string): CodedColumn {
  const cat = numericLevels(data, col);
  if (!cat) return { ok: true, values: codes, note: "" };
  if (cat.numbers) return { ok: true, values: codes.map((c) => cat.numbers![c] ?? NaN), note: "" };
  const present = [...new Set(codes)].sort((a, b) => a - b);
  if (present.length > 2) {
    return { ok: false, error: `${name} is a text column with ${present.length} levels, which have no numeric order; use Fit Model, or recode it.` };
  }
  const [zero, one] = present.map((c) => cat.levels[c] ?? String(c));
  return {
    ok: true,
    values: codes.map((c) => present.indexOf(c)),
    note: one === undefined ? "" : ` [${one} = 1, ${zero} = 0]`,
  };
}
