// The lazy-only half of plotsnapshot.ts (bundle diet, plans/BUNDLE_HEADROOM.md slice 34):
// the frozen-snapshot list thaw. Only lazy modules call them.
// The code moved here verbatim and plotsnapshot.ts re-exports it with `export *` -
// importers and tests are unchanged, and Rollup bundles this file with the
// lazy chunks that use it. architecture.test.ts ("re-exported lazy half")
// keeps eager modules off it.

import type { ColorScatterSpec } from "./colorscatter";
import { mapNullish } from "./plotsnapshot";

/** Frozen null-normalized lists back to their `undefined`-holed render shape. */
export const thawList = <T>(list: (T | null)[] | null): (T | undefined)[] | undefined =>
  mapNullish(list, undefined);

/** Frozen entries back to the `Map` shape `PlotViewport` expects. */
export const thawEntries = <T>(entries: readonly (readonly [number, T])[]) => new Map(entries);

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const rgb = (c: unknown): boolean => c === null || (Array.isArray(c) && c.length === 3 && c.every(finite));

/** `specs` with every frozen colour scale that is not a well-formed `ResolvedColorScale` taken off (the series then reads as the older
 *  colormap rule): a snapshot is a saved file, and the painter indexes the stops. */
export function thawScales(specs: Map<number, ColorScatterSpec>): Map<number, ColorScatterSpec> {
  return new Map([...specs].map(([k, s]) => {
    const c = s.scale;
    if (!c || (Array.isArray(c.stops) && c.stops.length > 1 && c.stops.every((x) => rgb(x) && x !== null) && finite(c.lo) && finite(c.hi) && rgb(c.under) && rgb(c.over) && rgb(c.bad))) return [k, s];
    const { scale: _dropped, ...rest } = s;
    void _dropped;
    return [k, rest];
  }));
}
