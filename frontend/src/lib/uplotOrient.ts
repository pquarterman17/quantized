// Horizontal bars (an Origin bar graph, plot type 215): the plot turns on
// its side. Origin draws such a layer with its X axis VERTICAL and Y along
// the bottom; uPlot does the same through scale orientation (`ori`), so the
// "x" scale still holds X — limits, formats and log state stay with the
// axis they belong to — and only the geometry rotates. `BAR_PATHS` reads
// the orientation and lays the bars along it; the export draws the same
// (`calc/figure_orient.py`).
//
// Applied when any series asks for horizontal bars (`SeriesStyle.bars ===
// "horizontal"`): Origin rotates the whole layer, not one curve. The same
// rotation serves Plot > "Exchange X-Y axes" (`PlotView.exchangeXY`, any
// curve type): `isTurned` is "bars OR exchanged", so a graph is turned once
// -- never flipped back by having both.
//
// Bundle diet slice 27 (plans/BUNDLE_HEADROOM.md): the overlay half -- the
// upright view, its canvas context and the draw-hook wrapper -- moved
// verbatim to lib/uplotTurn.ts, a LAZY chunk that every session starts
// loading when this module loads (app startup), the `lib/regionDecorLoader.ts`
// shape. `orientPlugins` hands the plugins back unchanged until it lands; a
// turned plot built before then (its axes and bars already turned: those
// stay here) rebuilds once it settles (Stage/useLazyPlotParts.ts).
import type uPlot from "uplot";
import type { SeriesStyle } from "./seriesStyleTypes";
import type { PlotTool } from "./uplotOpts";

export function hasHorizontalBars(styles: readonly (SeriesStyle | undefined)[] | undefined): boolean {
  return (styles ?? []).some((s) => s?.bars === "horizontal");
}

/** The layer is turned: horizontal bars, or X and Y exchanged by the user. */
export const isTurned = (styles: readonly (SeriesStyle | undefined)[] | undefined, exchange?: boolean): boolean =>
  !!exchange || hasHorizontalBars(styles);

/** `isTurned` of a store state (the Stage toolbar, the drop bands, the axis hit test). */
export const turnedOf = (s: { seriesStyles: Record<number, SeriesStyle | undefined>; exchangeXY: boolean }): boolean =>
  isTurned(Object.values(s.seriesStyles), s.exchangeXY);

/** `{scales, axes}`, rotated for a turned layer; unchanged otherwise. The
 *  X axis moves to the left (side 3), the Y axis to the bottom (side 2) and
 *  a secondary Y to the top (side 0); an axis opposite X to the right. Each
 *  keeps its own `size`: `buildOpts` measures a turned axis for its own side. */
export function orientAxes(
  scales: uPlot.Scales,
  axes: uPlot.Axis[],
  styles: readonly (SeriesStyle | undefined)[] | undefined,
  exchange?: boolean,
): { scales: uPlot.Scales; axes: uPlot.Axis[] } {
  if (!isTurned(styles, exchange)) return { scales, axes };
  const turned: uPlot.Scales = {};
  for (const [key, sc] of Object.entries(scales)) turned[key] = { ...sc, ori: key === "x" ? 1 : 0 };
  const [x, y, ...rest] = axes;
  return {
    scales: turned,
    axes: [
      { ...x, side: 3 },
      { ...y, side: 2 },
      ...rest.map((a) => ({ ...a, side: a.scale === "x" ? 1 as const : 0 as const })),
    ],
  };
}

// ── Overlays on a turned plot ───────────────────────────────────────────────
//
// Every overlay plugin is written for an upright plot: it asks uPlot where a
// value sits (`valToPos`) and draws with the x position across and the y
// position down, relative to `u.bbox`. On a turned plot both positions come
// back along the other axis. Rather than teach each overlay about rotation,
// `orientPlugins` hands their DRAW hooks an upright VIEW of the plot and
// turns the canvas under them: in the view, X runs left to right and Y
// bottom to top over a bbox of the plot's turned size; the canvas transform
// (a transpose with both axes flipped, so "low" and "high" keep their
// meaning — off-scale markers point the right way) puts every stroke, fill
// and point where the turned plot shows that value. Text is drawn upright at
// its anchor. This covers reference lines, region shades, annotations,
// error bars and spans, colour-mapped series, off-scale markers and the axis
// extras alike, and nothing in those modules changes.
//
// Pointer tools read mouse offsets, which no view can turn. Each reads them through the one transform
// (lib/uplotPointer.ts, lib/uplotPointerPx.ts): the box (Select rows, the baseline Region), lasso and Pick tools, and
// the drag tools (Pan, Measure, Region stats, Integrate, Peak / FWHM, Live fit), so every tool gives a turned plot the
// numbers it gives an upright one over the same data, and so do wheel zoom (per scale axis) and the reference-line drag.
// Drag editing of annotations and shapes lays each object out through the same upright view and maps it to canvas px (lib/turnedOverlayHit.ts); so does drawing a NEW shape (lib/shapeDrawGesture.ts). The cursor and its readout need nothing: uPlot moves the crosshair
// with the orientation and the readout reads the cursor's data index.

/** Tools that work on a turned plot: everything else reads raw pointer
 *  positions along the upright axes. */
export const TURNED_TOOLS: readonly PlotTool[] = [
  "pointer", "zoom", "cursor", "select", "lasso", "pick", "region", "pan", "measure", "stats", "integ", "fwhm", "qfit",
];
export const TURNED_TOOL_NOTE =
  "Not available on a turned plot";

/** `args` for a turned plot: a pointer-driven tool falls back to zoom, and
 *  the hooks that read raw upright offsets are off. Unchanged otherwise. */
export function orientArgs<A extends OrientableArgs>(args: A): A {
  if (!isTurned(args.seriesStyles, args.exchangeXY)) return args;
  return {
    ...args,
    tool: TURNED_TOOLS.includes(args.tool) ? args.tool : "zoom",
    // the titles keep their look; a move given for the upright plot waits until the plot is upright again, and nothing is dragged
    axisLabelEdit: args.axisLabelEdit && { ...args.axisLabelEdit, offsets: {}, interactive: false },
    peakWizardEdit: undefined,
    anchorEdit: undefined,
  };
}

interface OrientableArgs {
  exchangeXY?: boolean;
  seriesStyles?: (SeriesStyle | undefined)[];
  tool: PlotTool;
  annotationEdit?: unknown;
  axisLabelEdit?: unknown;
  shapeEdit?: unknown;
  peakWizardEdit?: unknown;
  anchorEdit?: unknown;
}

type TurnModule = typeof import("./uplotTurn");

let turn: TurnModule | null = null;
let turnSettled = false;
/** Settles once the overlay half has loaded -- or failed to (offline: the
 *  overlays of a turned plot draw upright, never a crash). */
export const orientTurnSettled: Promise<void> = import("./uplotTurn")
  .then(
    (m) => {
      turn = m;
    },
    () => {},
  )
  .then(() => {
    turnSettled = true;
  });
export const orientTurnReady = (): boolean => turnSettled;

/** A series path builder written for an upright plot (X across, Y down the canvas), for a plot that may be turned: its
 *  paths mirrored onto the turned plot (lib/uplotTurn.ts `turnedPaths`). uPlot's own builders, the bars and the loop
 *  line read the orientation themselves and are NOT wrapped; every other builder of ours is, where it is defined
 *  (step-mid, the connect kinds, the stacked areas), so a builder that wraps another gets a base that is already
 *  right. Unchanged on an upright plot, and until the overlay half has loaded (the plot is rebuilt when it settles). */
export const orientPaths = (b: uPlot.Series.PathBuilder): uPlot.Series.PathBuilder =>
  (u, ...a) => (turn && u.scales?.x?.ori === 1 ? turn.turnedPaths(b(u, ...a)) : b(u, ...a));

/** `plugins` with their draw hooks given the upright view of a turned plot
 *  (module notes); unchanged on an upright plot, and until the overlay half
 *  (lib/uplotTurn.ts) has loaded. */
export function orientPlugins(
  plugins: uPlot.Plugin[],
  styles: readonly (SeriesStyle | undefined)[] | undefined,
  exchange?: boolean,
): uPlot.Plugin[] {
  if (!isTurned(styles, exchange) || !turn) return plugins;
  return turn.turnPlugins(plugins);
}
