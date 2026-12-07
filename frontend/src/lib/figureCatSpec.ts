// A category axis on the export request (item 54, P6): the levels the canvas draws (`lib/catLevels.ts` is the one resolver) travel as
// `x_cat` / `y_cat`, and the server maps the axis' values to their positions (`calc/axis_levels.py`). Without them a picked or text
// column drew its raw codes in the file. Origin's own text X (`metadata.x_category_labels`) is read by the server from the metadata.

import { catLevels } from "./catLevels";
import { channelModelingType, isCategorical } from "./modeling";
import { withLabelColumn } from "./labelColumn";
import { axisFmtParam, type AxisFormat, type Dataset } from "./types";

export interface CatWire { values: number[]; labels: string[] }
export const wire = (c: ReturnType<typeof catLevels>): CatWire | undefined => (c ? { values: c.levels, labels: c.labels } : undefined);

/** `x_cat` / `y_cat` for a plot of `plotted` channels (the level channels: the canvas counts a hidden series toward an axis' levels, so the caller
 *  passes the hidden ones too). `taken`: the channels of Y3 and further axes. `splits`: a group split, an encoding, facets or X breaks, whose series are
 *  not the channels, so the left Y is not a category axis there (the canvas' rule). */
export function catSpec(
  st: { xKey: number | null; y2Keys: readonly number[] | null; xFmt: AxisFormat; yFmt: AxisFormat; y2Fmt?: AxisFormat | null },
  live: Dataset | null | undefined,
  plotted: readonly number[],
  splits: boolean,
  taken: ReadonlySet<number> = new Set(),
): { x_cat?: CatWire; y_cat?: CatWire; y2_cat?: CatWire } {
  const ds = live?.data;
  if (!live || !ds) return {};
  const own = st.xKey == null && Array.isArray(ds.metadata?.x_category_labels); // Origin's text X: the metadata
  const xCat = !own && (!!st.xFmt.category || (st.xKey != null && isCategorical(channelModelingType(live, st.xKey)))) ? wire(catLevels(ds, [st.xKey ?? -1], true)) : undefined;
  const yCat = splits ? undefined : wire(catLevels(ds, plotted.filter((c) => !st.y2Keys?.includes(c) && !taken.has(c)), !!st.yFmt.category));
  // Y2 (item 54): its own curves (not those of Y3 and further axes: they carry their own levels, `y_axes[].cat`, lib/multiYWire.ts)
  const y2Cat = splits ? undefined : wire(catLevels(ds, plotted.filter((c) => st.y2Keys?.includes(c) && !taken.has(c)), !!st.y2Fmt?.category));
  return { ...(xCat ? { x_cat: xCat } : {}), ...(yCat ? { y_cat: yCat } : {}), ...(y2Cat ? { y2_cat: y2Cat } : {}) };
}

/** `x_fmt` / `y_fmt`: the axes' formats, with the ticks a label column gives (P29, `lib/labelColumn.ts`). */
export const axisFmtSpec = (st: { xKey: number | null; xFmt: AxisFormat; yFmt: AxisFormat }, data: Dataset["data"] | undefined, plotted: readonly number[]) => ({
  x_fmt: axisFmtParam(withLabelColumn(st.xFmt, data, st.xKey ?? -1)),
  y_fmt: axisFmtParam(withLabelColumn(st.yFmt, data, plotted[0])),
});
