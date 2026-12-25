// A function plot (F-1667): Origin draws it from a formula (`y = 0.9*x`), not from a worksheet. The importer states its points as
// `OriginCurve.function` (`book` and `x` are empty, `y` is Origin's name for it, `F2`). It belongs to no imported book, so it is
// drawn only through the overlay builder, from a small sheet of its own made here.
//
// LAZY: only `lib/originOverlayFigure` (the lazy apply body) and what it loads import this.

import type { Dataset, OriginCurve } from "./types";

const views = new WeakMap<object, Dataset>();

/** The points of the function plot `c` as a sheet: X, and one column named by Origin's name for it. */
export function functionSheet(c: OriginCurve): Dataset | undefined {
  const fn = c.function;
  if (!fn?.x?.length) return undefined;
  let view = views.get(fn);
  if (!view) {
    view = {
      id: `function#${c.y}:${fn.x[0]}:${fn.x[fn.x.length - 1]}:${fn.formula}`, // the overlay keys its blocks by the id
      name: c.y,
      data: {
        time: fn.x,
        values: fn.y.map((v) => [v ?? NaN]),
        labels: [`y = ${fn.formula}`],
        units: [""],
        metadata: { origin_column_names: [c.y], origin_book: "", x_column_name: "" },
      },
    };
    views.set(fn, view);
  }
  return view;
}
