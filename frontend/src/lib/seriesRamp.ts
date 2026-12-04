// Colour gradient across a graph's N curves (origin gap audit 4 G1): Origin's
// colour-list / colormap increment. A graph with a ramp colours its plotted
// series by sampling a continuous colormap evenly from the first curve to the
// last, so 12 temperatures run blue to red instead of repeating the 8-colour
// palette. It is a per-graph setting (`PlotView.seriesRamp`), so it is saved
// with the window, undoable and carried by graph templates.
//
// THE RAMP IS RESOLVED ONCE, TO LITERAL HEX, ON THE CHANNEL STYLES. Every
// curve without an explicit colour gets `color: "#rrggbb"` on its channel
// style before anything draws (`seriesRampImpl.rampSeriesStyles`): the canvas
// (`Stage/useSeriesRamp`, ahead of `usePlotPayload` and the x-break panels),
// the legend that follows the canvas' style list, and the export
// (`figureSpec.buildFigureSpecForView`, ahead of `buildExportStyles`, which
// then ships those hexes as chosen colours). Neither side recomputes a colour
// the other picked, and the backend never learns that a ramp exists.
//
// THE SAME VIEWS REFUSE IT ON BOTH SIDES (`rampApplies`): a grouped, faceted,
// stacked, polar or statistics view, and a window whose document pins its
// publication styles or encodes colour by a factor — the same refusals the
// P3.3 cycle makes (`seriesStyleCycle.overlayModesMatchTheCanvas`), for the
// same reason: their export does not reproduce the flat series list. The gate
// is `seriesRampImpl.rampApplies`.
//
// FORWARD COMPATIBILITY of the nested keys `colors`, `dashes`, `symbols` and `vary` (wave 53): SAFE-DROP, classified by hand against
// `git show v0.46.0:frontend/src/lib/seriesRamp.ts`: its `sanitizeSeriesRamp` returns null unless `map` is a known map and keeps
// only `map`, `reverse` and `order`. A file with lists and no gradient opens there with the palette's colours and cycle (the lists
// are lost, no curve is drawn wrong); a gradient keeps drawing as a gradient. `seriesRamp` is gated already (workspaceForwardCompat).
//
// This module is EAGER, small and pure: the type and its sanitizer. The gate,
// the colormaps and the resolver are `seriesRampImpl.ts`: the canvas reaches it
// through the lazy marks chunk, the export spec builder imports it.

export const RAMP_MAPS = ["viridis", "plasma", "magma", "cividis", "coolwarm", "turbo"] as const;
export type RampMap = (typeof RAMP_MAPS)[number];

/** A graph's colour gradient and the lists its curves take in turn (`PlotView.seriesRamp`; wave 53, Origin's Line > Group).
 *  `order: "value"` ranks the curves by the first number in each legend label (a temperature, a field) instead of their
 *  plotted order, used only when EVERY plotted curve's label has one. `colors` (`#rrggbb`), `dashes` and `symbols` (names
 *  of `seriesRampImpl.LIST_DASHES` and of a shape) are the curves' own lists: the curve at position i takes entry i
 *  modulo the length; the colour list is used only without a `map`. `vary` is this graph's own answer to the preference
 *  "Vary dash and marker" (true, false or a subgroup size), absent = the preference decides. A curve's own value always
 *  wins over every list. Names and colours are checked where they are applied (`seriesRampImpl.cleanLists`, lazy): an
 *  entry that is not valid is skipped, never drawn. */
export interface SeriesRamp {
  map?: RampMap;
  reverse?: boolean;
  order?: "index" | "value";
  colors?: string[];
  dashes?: string[];
  symbols?: string[];
  vary?: boolean | number;
}

const strings = (v: unknown): string[] | undefined => {
  const out = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length < 24).slice(0, 24) : [];
  return out.length ? out : undefined;
};

/** A valid ramp from untrusted input (a `.dwk`, a template), else null. */
export function sanitizeSeriesRamp(v: unknown): SeriesRamp | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const map = RAMP_MAPS.includes(o.map as RampMap) ? (o.map as RampMap) : undefined;
  const [colors, dashes, symbols] = [map ? undefined : strings(o.colors), strings(o.dashes), strings(o.symbols)];
  const n = o.vary;
  const vary = typeof n === "boolean" || (typeof n === "number" && Number.isInteger(n) && n >= 2 && n <= 64) ? n : undefined;
  if (!map && !colors && !dashes && !symbols && vary === undefined) return null;
  return {
    ...(map ? { map } : {}), ...(map && o.reverse === true ? { reverse: true } : {}), ...(map && o.order === "value" ? { order: "value" } : {}),
    ...(colors ? { colors } : {}), ...(dashes ? { dashes } : {}), ...(symbols ? { symbols } : {}), ...(vary !== undefined ? { vary } : {}),
  };
}

// Review L6: the canvas reaches the resolver through the lazy marks chunk. If
// that chunk failed to load (`marksLoader`, after two attempts), the canvas
// cannot draw the gradient, so NEITHER side may: the export skips it too
// (`seriesRampImpl.rampView`) and the dash cycle past the palette comes back
// (`seriesStyleCycle.windowCyclesSeriesStyles`), so 12 curves are never 8
// repeated colours with no dashes on screen.
let resolverLost = false;

/** Called by `marksLoader` when the chunk failed for good (the argument is for tests). */
export function loseRampResolver(lost = true): void {
  resolverLost = lost;
}

/** Does `ramp` act in this session (set, and its resolver reachable)? */
export const rampLive = (ramp: SeriesRamp | null | undefined): boolean => !!ramp && !resolverLost;
/** Does the ramp colour every curve with a hue of its own (a gradient never repeats a hue)? */
export const rampGradient = (ramp: SeriesRamp | null | undefined): boolean => rampLive(ramp) && !!ramp?.map;
