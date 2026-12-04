// The axis titles' right-click Format (size / bold / italic) and dragged
// offsets on the export wire. The canvas draws both (`uplotRichLabels`); the
// request used to carry neither, so a resized, bolded or moved title exported
// as the preset's plain one (`tests/fixtures/wire/axis_titles.json`). The size
// rides in POINTS (the canvas px x 0.75, `annotationSizePt`, the one conversion
// an annotation's `size` takes too); the dragged offset still rides as screen px
// read as points (`calc/figure_axis_titles.py`). A facet grid sends neither (its
// canvas draws plain titles) but still sends the legend / plot-title fonts (`textFontsWire`). An x-axis break view still sends both (the
// backend may decline the break and draw the flat figure), and the break
// renderer skips them, as the break panels do.

import type { FigureSpec, TextFontWire } from "./api/figures";
import { annotationSizePt } from "./figureOverrides";
import { loadMarks, marks } from "./marksLoader";
import type { PlotView } from "./plotview";
import type { AxisKey, AxisLabelStyle } from "./types";

type AxisTitleWire = Pick<FigureSpec, "axis_label_styles" | "axis_label_offsets" | "text_fonts">;

const AXES: readonly AxisKey[] = ["x", "y", "y2"];

/** One text font on the wire: size in POINTS, bold / italic only when set; undefined when the template's font is kept. */
function fontWire(s: AxisLabelStyle | undefined): AxisLabelStyle | undefined {
  const e: AxisLabelStyle = {
    ...(s?.size != null && Number.isFinite(s.size) ? { size: annotationSizePt(s.size) } : {}),
    ...(s?.bold ? { bold: true } : {}),
    ...(s?.italic ? { italic: true } : {}),
  };
  return Object.keys(e).length > 0 ? e : undefined;
}

/** The request's `text_fonts`: the legend's and the plot title's font. EVERY layout sends it (a facet grid, an x-break
 *  figure, a page panel and the flat plot), as each draws the title and the legend; `{}` when neither is set. */
export function textFontsWire(st: Pick<PlotView, "legendFont" | "titleFont" | "legendLook">, plotted?: readonly number[]): Pick<FigureSpec, "text_fonts"> {
  if (st.legendLook && !marks()) void loadMarks(); // (a legend that draws the look has loaded it long before an export asks)
  const look = st.legendLook ? marks()?.legendLookWire(st.legendLook, plotted) : undefined; // the legend's box, text and rows (lib/legendLookWire.ts, in the marks chunk)
  const legend = { ...fontWire(st.legendFont), ...look };
  const fonts = { legend: Object.keys(legend).length ? (legend as TextFontWire) : undefined, title: fontWire(st.titleFont) };
  return fonts.legend || fonts.title ? { text_fonts: Object.fromEntries(Object.entries(fonts).filter(([, f]) => f)) } : {};
}

/** The request fields for `st`'s axis-title Format and offsets; `{}` when no
 *  title is formatted or moved. */
export function axisTitleWire(st: Pick<PlotView, "axisLabelStyles" | "axisLabelOffsets" | "legendFont" | "titleFont" | "legendLook">, plotted?: readonly number[]): AxisTitleWire {
  const styles: Partial<Record<AxisKey, AxisLabelStyle>> = {};
  const offsets: Partial<Record<AxisKey, [number, number]>> = {};
  for (const axis of AXES) {
    const s = st.axisLabelStyles[axis];
    const entry: AxisLabelStyle = {
      ...(s?.size != null && Number.isFinite(s.size) ? { size: annotationSizePt(s.size) } : {}),
      ...(s?.bold ? { bold: true } : {}),
      ...(s?.italic ? { italic: true } : {}),
    };
    if (Object.keys(entry).length > 0) styles[axis] = entry;
    const o = st.axisLabelOffsets[axis];
    if (o && o.every(Number.isFinite) && (o[0] !== 0 || o[1] !== 0)) offsets[axis] = [o[0], o[1]];
  }
  return {
    ...textFontsWire(st, plotted),
    ...(Object.keys(styles).length > 0 ? { axis_label_styles: styles } : {}),
    ...(Object.keys(offsets).length > 0 ? { axis_label_offsets: offsets } : {}),
  };
}
