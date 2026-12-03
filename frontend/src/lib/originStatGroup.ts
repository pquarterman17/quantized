// The categories a box / violin page of ONE plotted column groups by (F-561). Origin's box chart over a Y column whose
// worksheet designates a TEXT column as X draws one box per category of that column, in order of first appearance (soil
// deep Graph2, 6 and 7: R-squared by "0-10 cm", "10-30 cm", ">30 cm", the group sizes 69, 45 and 18 against Origin's
// saved pictures, and every violin layer of that project's merged pages). Without it the Stat stage drew ONE violin of
// every row. Only the proven shape reads: a single plotted column, a text column designated X, at least two categories
// (several plotted columns are the per-column boxes of `figureStatState`, and stay so). LAZY with its callers.

import { withTextGroupData } from "./groupableColumns";
import type { Dataset, OriginCurve } from "./types";

/** The channel (in the Stat stage's text-augmented dataset, `withTextGroupData`) of the text column the single curve
 *  groups by, or null when the page does not group. */
export function textXGroupChannel(curves: readonly OriginCurve[], ds: Dataset): number | null {
  if (curves.length !== 1) return null;
  const meta = (ds.data.metadata ?? {}) as Record<string, unknown>;
  if (String(meta.x_column_name ?? "") !== "") return null; // a numeric X is the plot's own axis
  const text = meta.origin_text_columns;
  const designations = meta.column_designations;
  if (!text || typeof text !== "object" || !designations || typeof designations !== "object") return null;
  const xText = Object.keys(text).filter((k) => (designations as Record<string, unknown>)[k] === "X");
  if (xText.length !== 1 || xText[0] === curves[0].y) return null;
  const cells = (text as Record<string, unknown>)[xText[0]];
  if (!Array.isArray(cells) || new Set(cells.map((c) => String(c ?? "").trim()).filter((c) => c !== "")).size < 2) return null;
  const augmented = withTextGroupData(ds.data);
  const at = augmented.labels.indexOf(xText[0]);
  return at >= ds.data.labels.length ? at : null; // appended by `withTextGroupData`; a real channel of that name is not it
}

/** `refs` with the group pick set for a per-category plot (box, violin, strip, half violin) that groups (above). */
export function withTextXGroup<R extends { group: [number, string] | null }>(refs: R, stat: string, curves: readonly OriginCurve[], ds: Dataset): R {
  if (stat !== "box" && stat !== "violin" && stat !== "strip" && stat !== "sideviolin") return refs;
  const at = textXGroupChannel(curves, ds);
  return at === null ? refs : { ...refs, group: [at, withTextGroupData(ds.data).labels[at]] };
}
