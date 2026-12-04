// A column's SHORT NAME (Origin's "short name": the name formulas use, A, B, ... by default). Here the letter stays the
// default and is valid everywhere; a user may add a short name per column (`ColumnProps.short`), and a formula accepts the
// letter or the short name.
//
// STORAGE BY LETTER: a formula that names a column by its short name is stored with the column's LETTER
// (`resolveColumnNames`, lib/formulaRefs.ts, run when a formula is added or edited, as it already is for col("Long Name")).
// So a saved file means the same in v0.46.0, which does not know short names (it keeps the letters and drops the names), no
// version step is needed, and a rename leaves nothing to rewrite: the stored formulas never held the name.
//
// RULES: a name starts with a letter and holds letters, digits and underscores (at most 31); it is unique among the
// sheet's short names without regard to case; it is not a column's letter, nor shaped like one or like a cell reference
// (A, AB, A1: letters win everywhere in the formula language; a cell reference has at most three letters), nor `x`, a constant or a function of the language; and it
// is not another column's long name (a bare long name stands for its column, so the two would name different columns).

import { channelLetter } from "./formula";
import { CONSTS } from "./formulaFuncs";
import { compileFormula } from "./formulaParser";
import type { ColumnProps } from "./columnProps";

export const SHORT_NAME_MAX = 31;
const SHAPE = /^[A-Za-z][A-Za-z0-9_]*$/;
const KEYWORDS = ["x", "and", "or", "not"];

type Props = Readonly<Record<number, Pick<ColumnProps, "short"> | undefined>> | undefined;

/** The valid short names by column, a name held by two columns going to the first (a file or a copy may repeat one). */
export function shortNames(props: Props, count: number): Map<number, string> {
  const out = new Map<number, string>();
  const seen = new Set<string>();
  for (let c = 0; c < count; c++) {
    const s = props?.[c]?.short;
    if (typeof s !== "string" || !SHAPE.test(s) || s.length > SHORT_NAME_MAX || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.set(c, s);
  }
  return out;
}

/** The column whose short name is `name` (exactly, else without regard to case: the names are unique that way). */
export function shortIndex(props: Props | undefined, count: number, name: string): number | undefined {
  if (!props) return undefined;
  const names = shortNames(props, count);
  const key = name.toLowerCase();
  return [...names].find(([, s]) => s === name)?.[0] ?? [...names].find(([, s]) => s.toLowerCase() === key)?.[0];
}

/** What the header calls column `col`: its short name, else its letter. */
export const columnShown = (props: Props, col: number, count: number): string => shortNames(props, count).get(col) ?? channelLetter(col);

/** Is `name` a function the formula language knows? The parser is the authority: an unknown name fails to compile with "unknown function". */
function isFunction(name: string): boolean {
  for (const n of [name, name.toLowerCase()]) {
    try {
      compileFormula(`${n}(1)`);
      return true;
    } catch (e) {
      if (!/unknown function/i.test(e instanceof Error ? e.message : "")) return true; // known, only its arguments are wrong
    }
  }
  return false;
}

/** Why `name` cannot be column `col`'s short name, or null. A blank name is always fine (it clears). */
export function shortNameRefusal(
  data: { labels: readonly string[] },
  props: Props,
  col: number,
  name: string,
): string | null {
  const n = name.trim();
  if (n === "") return null;
  if (!SHAPE.test(n)) return "A short name starts with a letter and holds only letters, digits and underscores.";
  if (n.length > SHORT_NAME_MAX) return `A short name has at most ${SHORT_NAME_MAX} characters.`;
  const low = n.toLowerCase();
  if (/^[A-Z]+$/.test(n) || /^[A-Za-z]{1,3}[0-9]+$/.test(n) || data.labels.some((_, c) => channelLetter(c).toLowerCase() === low))
    return `"${n}" looks like a column letter or a cell reference; letters always keep their meaning in formulas.`;
  if (KEYWORDS.includes(low) || Object.hasOwn(CONSTS, low) || isFunction(n)) return `"${n}" is already a word of the formula language.`;
  const other = [...shortNames(props, data.labels.length)].find(([c, s]) => c !== col && s.toLowerCase() === low);
  if (other) return `"${n}" is already the short name of column ${channelLetter(other[0])}.`;
  const clash = data.labels.findIndex((l, c) => c !== col && l.trim().toLowerCase() === low);
  if (clash >= 0) return `"${n}" is the long name of column ${channelLetter(clash)}; a formula would not know which column it means.`;
  return null;
}
