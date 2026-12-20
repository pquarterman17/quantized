// "Plot loops separately": one worksheet that holds several loops (the 2 K, 4 K and 6 K sweeps of one file) drawn as
// one series per loop, each named by its level, so the plot's own colours and legend tell them apart. The default plot
// of the file is never changed: this only builds the worksheet a click adds. Pure: no store, no React.

import type { HysteresisLoopEntry } from "./api/magnetometry";
import { loopLabel } from "./hysteresisLoopRows";
import type { DataStruct } from "./types";

/** X = the field of every finite (H, M) pair, one moment column per loop holding that loop's rows and gaps elsewhere. */
export function loopsPlotData(
  h: readonly number[], m: readonly number[], loops: readonly HysteresisLoopEntry[],
  names: { field: string; hUnit: string; moment: string; mUnit: string; held: Readonly<Record<string, string>> },
): DataStruct {
  // Each series is named by its level alone: the Y axis title carries the moment, the legend stays short.
  const labels = loops.map((loop) => loopLabel(loop, names.held));
  return {
    time: [...h],
    values: h.map((_v, row) => loops.map((loop) => (row >= loop.start && row < loop.stop ? m[row] : Number.NaN))),
    labels,
    // No unit per series: the legend would read "Temperature = 2.00 K (emu)". The moment's unit is in the Y title.
    units: loops.map(() => ""),
    metadata: { moment_unit: names.mUnit, x_column_name: names.field, x_column_long: names.field, x_column_unit: names.hUnit, hysteresis_loops_plot: true },
  };
}
