// Persisted figure-override compaction, moved verbatim out of
// lib/figureOverrides.ts (bundle diet slice 12, plans/BUNDLE_HEADROOM.md).
// The entry needs only `compactOverrides`; the field-by-field validator
// (`sanitizeFigureOverrides`) lives in lib/figureOverridesParse.ts, reached
// only from workspace-load and lazy paths. figureOverrides.ts re-exports both.

import type { FigureOverrides } from "./figureOverrides";
const emptyObject = (v: unknown): boolean =>
  typeof v === "object" &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v).every((x) => x === undefined);

/** Drop undefined leaves and empty groups; returns null when NOTHING is set
 *  (so the request omits the key entirely and presets rule untouched). */
export function compactOverrides(ov: FigureOverrides): FigureOverrides | null {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ov)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      // limits: keep only when at least one bound is set; annotations/breaks/shapes/
      // ref_lines/region_shades: non-empty
      if (
        (k === "annotations" || k === "x_breaks" || k === "shapes" || k === "ref_lines" || k === "region_shades") &&
        v.length === 0
      )
        continue;
      if ((k === "x_lim" || k === "y_lim" || k === "y2_lim") && v.every((b) => b === null))
        continue;
      out[k] = v;
    } else if (typeof v === "object" && v !== null) {
      const grp = Object.fromEntries(
        Object.entries(v).filter(([, x]) => x !== undefined),
      );
      if (!emptyObject(grp) && Object.keys(grp).length) out[k] = grp;
    } else {
      out[k] = v;
    }
  }
  return Object.keys(out).length ? (out as FigureOverrides) : null;
}
