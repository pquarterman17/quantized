// A log axis cannot place a value <= 0. uPlot still joins the neighbours of such a point to the axis floor, so a
// data line or a fit curve ran down to the bottom of the plot at a point the status line said was hidden (the export
// clips them; the screen now agrees). The point becomes a GAP: no segment is drawn to or from it. Reads the scales the
// plot is built with (`distr: 3` is log), so it follows whichever axis a series is on, y2 included.

import type uPlot from "uplot";

const LOG = 3; // uPlot distr: logarithmic

const isLog = (opts: uPlot.Options, scale: string | undefined): boolean => Number(opts.scales?.[scale ?? "y"]?.distr) === LOG;
const bad = (v: number | null | undefined): boolean => typeof v === "number" && Number.isFinite(v) && v <= 0;

/** `data` with every non-positive value on a log axis made a gap; the same array when no axis is log or nothing is hidden.
 *  A non-positive X on a log X axis gaps that row in every series. */
export function maskNonPositiveOnLog(data: uPlot.AlignedData, opts: uPlot.Options): uPlot.AlignedData {
  const logX = isLog(opts, "x");
  const xs = data[0] as ArrayLike<number | null | undefined>;
  const columns: (ArrayLike<number | null | undefined> | undefined)[] = [];
  for (let k = 1; k < data.length; k++) {
    const col = data[k] as ArrayLike<number | null | undefined>;
    const logY = isLog(opts, opts.series[k]?.scale);
    if (!logX && !logY) { columns.push(undefined); continue; }
    let out: (number | null | undefined)[] | null = null;
    for (let i = 0; i < col.length; i++) {
      if ((logY && bad(col[i])) || (logX && bad(xs[i]))) {
        out ??= Array.from(col);
        out[i] = null;
      }
    }
    columns.push(out ?? undefined);
  }
  if (columns.every((c) => c === undefined)) return data;
  return [data[0], ...columns.map((c, i) => c ?? data[i + 1]!)] as uPlot.AlignedData;
}
