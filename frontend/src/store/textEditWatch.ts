// A text-cell edit marks what read the text, wherever it was made (pass 16 U-a).
//
// Every numeric edit path ends in `touchDataset`, which marks the sheet's fits,
// its recalc outputs and its committed outputs stale. Text cells have no editor
// of their own yet (text columns are read-only in the grid), so a writer that
// replaces a sheet's `metadata.text_columns` / `origin_text_columns` has no such
// call to forget or remember: the first one that arrives (a text-cell editor, a
// paste, a macro) would leave a fit "Out of date" in its panel while a linked
// output read "Current", and a save would then stamp the new text as the state
// the output was computed from, so a reopened file read both as "Current".
//
// This subscription is the one chokepoint: a sheet whose text sidecars now
// hash differently from the state the store held a moment ago is touched, so
// the recalc mode applies exactly as for a number (Auto recalculates and marks
// what it cannot, Manual marks, None tracks nothing). The marks persist through
// a .dwk, because the save stamps `stale` from them.
//
// What it deliberately ignores (it must not turn a load or a recalc pass into an
// "edit"):
// - a change that also replaced `analysisResults` (loading a workspace, an undo
//   or redo of a result, committing one). Undo and redo of the DATA are touched
//   by `restoreTouching` already;
// - a derived or recipe worksheet: a recalc pass writes those, and it is
//   re-derived from its source anyway;
// - a sheet that is new to the store.
// Lazy: main.tsx imports it after boot, so none of it is in the eager bundle.

import { textFingerprint } from "../lib/textFingerprint";
import type { Dataset } from "../lib/types";
import { useApp } from "./useApp";

const sidecars = (d: Dataset): unknown[] => [d.data.metadata?.["text_columns"], d.data.metadata?.["origin_text_columns"]];

/** Ids present in both lists whose text sidecars changed in content. The cheap
 *  reference checks come first: a sheet whose sidecars are the same objects is
 *  never hashed. */
export function textEditedIds(before: readonly Dataset[], after: readonly Dataset[]): string[] {
  if (before === after) return [];
  const prev = new Map(before.map((d) => [d.id, d]));
  return after.filter((d) => {
    const p = prev.get(d.id);
    if (!p || p === d || d.derivedFrom || d.analysisRecipe || p.data.metadata === d.data.metadata) return false;
    const [a, b] = [sidecars(p), sidecars(d)];
    if (a[0] === b[0] && a[1] === b[1]) return false;
    return textFingerprint(p.data.metadata) !== textFingerprint(d.data.metadata);
  }).map((d) => d.id);
}

let stop: (() => void) | null = null;

/** Install once (a second call returns the same disposer). */
export function installTextEditWatch(): () => void {
  if (stop) return stop;
  const off = useApp.subscribe((s, prev) => {
    if (s.datasets === prev.datasets || s.analysisResults !== prev.analysisResults) return;
    for (const id of textEditedIds(prev.datasets, s.datasets)) s.touchDataset(id);
  });
  const dispose = (): void => { off(); stop = null; };
  stop = dispose;
  return dispose;
}
