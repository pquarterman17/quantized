// The lazy-only half of recipeFidelity.ts (bundle diet, plans/BUNDLE_HEADROOM.md slice 34):
// the whole-recipe source reader. Only lazy modules call it.
// The code moved here verbatim and recipeFidelity.ts re-exports it with `export *` -
// importers and tests are unchanged, and Rollup bundles this file with the
// lazy chunks that use it. architecture.test.ts ("re-exported lazy half")
// keeps eager modules off it.

import type { RecipeFidelitySlice } from "./recipeFidelity";

/** Are EVERY workspace-backed recipe source whole — the lists the load
 *  judged (`recipeSourcesComplete`) AND no carried fit models? The one
 *  reader of the verdict (the Recipe Library panel). Derived from the carry
 *  on every read rather than folded into the flag at load: the carry is
 *  undoable and the flag is not, so a stored combination would disagree
 *  with the carry after an undo (undoing "remove all" brings the carry back,
 *  but not a `false`). */
export function recipeSourcesWhole(s: RecipeFidelitySlice): boolean {
  return s.recipeSourcesComplete && s.fitModelCarry.length === 0;
}

// The carry's lineage (grow vs replace): only the lazy workspace load and merge ask (bundle diet).

// Which carries are the SAME project's, grown: an append and a refused merge
// grow the carry (`grownCarry`), while a load, "remove all" and an undo
// REPLACE it. The async merge (store/workspaceHydration.ts's
// `adoptFitModels`) writes its refused records only into a carry that grew
// from the one it started with — never into another project's (PR #432
// review: comparing identity alone lost them when a second append landed
// first). Each grown array remembers the array its lineage began with.
const carryRoots = new WeakMap<unknown[], unknown[]>();

const rootOf = (carry: unknown[]): unknown[] => carryRoots.get(carry) ?? carry;

/** `carry` with `more` appended — the same project's carry, grown. */
export function grownCarry(carry: unknown[], more: readonly unknown[]): unknown[] {
  const next = [...carry, ...more];
  carryRoots.set(next, rootOf(carry));
  return next;
}

/** Is `current` the carry `expected` was, or grown from it — not a load's,
 *  a "remove all"'s or an undo's replacement? */
export function carryGrewFrom(current: unknown[], expected: unknown[]): boolean {
  if (current === expected) return true;
  return (
    rootOf(current) === rootOf(expected) &&
    current.length >= expected.length &&
    expected.every((r, i) => current[i] === r)
  );
}
