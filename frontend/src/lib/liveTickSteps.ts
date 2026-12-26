// The major tick increment the focused canvas actually DREW on each axis,
// offered to an export as a hint (`x_step_hint` / `y_step_hint` /
// `y2_step_hint`). 0.34.0 copied it into `x_step` / `y_step` (figures
// integration: the screen read 2, 4, ... where the export's AutoLocator chose
// 2.5, 5, ...), which crowded short export axes; the backend now takes the
// hint only when it fits the laid-out axes (`calc.tick_hint`).
//
// Module-scope seam like `lib/waterfallOffset.publishLiveWaterfallSpan`: the
// focused stage's canvas publishes (`lib/liveTicksPlugin.ts`), the export
// reads at command time, keyed by the plot WINDOW that drew them, so neither a
// refocus race nor another figure of the same dataset ever carries them.
// Not store state -- publishing must cause no
// re-render. Reading the ticks and turning them into hints is export-only and
// lives in the lazy export path (`lib/liveTickStepsSpec.ts`).

/** What the canvas publishes: uPlot's own axes, read when an export asks. */
export interface DrawnCanvas {
  /** The plot window the canvas drew (the focused one). */
  windowId: string | null;
  /** `_splits`: the tick positions as drawn; `_values`: their labels; `splits`: the function that placed them. */
  axes: readonly { scale?: string; splits?: unknown; _splits?: readonly (number | null)[] | null; _values?: readonly (string | null)[] | null }[];
}

/** The last published canvas (read through `liveTickStepsSpec.readLiveTickSteps`, which
 *  lives on the lazy export path so the startup bundle carries only this publish half). */
export let drawnCanvas: DrawnCanvas | null = null;

/** Publish (or clear, with null) what the focused canvas drew. */
export function publishLiveTickSteps(v: DrawnCanvas | null): void {
  drawnCanvas = v;
}
