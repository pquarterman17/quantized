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

import type { FigureSpec, TextFontWire, TitleWire } from "./api/figures";
import { annotationSizePt } from "./figureOverrides";
import { legendLookWire } from "./legendLookWire";
import type { PlotView } from "./plotview";
import { richFor } from "./richSpans";
import { lookOf, titleHidden } from "./titleLook";
import type { AxisKey, AxisLabelStyle } from "./types";

type AxisTitleWire = Pick<FigureSpec, "axis_label_styles" | "axis_label_offsets" | "text_fonts">;

/** The title look on the wire (`calc/figure_axis_titles.py`, `calc/figure_text_fonts.py`): family and colour of any title, an axis
 *  title's `rotation` (degrees counter-clockwise) and `hidden`, the plot title's `align` and dragged `offset` (screen px read as points). */
function lookWire(s: AxisLabelStyle | undefined, axis: AxisKey | "title", label?: string | null): TitleWire {
  const l = lookOf(s);
  return {
    ...(l.family ? { family: l.family } : {}),
    ...(l.color ? { color: l.color } : {}),
    ...(axis !== "title" && l.rot !== undefined ? { rotation: l.rot } : {}),
    ...(axis !== "title" && titleHidden(label) ? { hidden: true } : {}),
    ...(axis !== "title" && !titleHidden(label) && richFor(l.rich, label ?? "") ? { rich: l.rich } : {}), // span tags, only while the same text as the plain label
    ...(axis === "title" && richFor(l.rich, label ?? "") ? { rich: l.rich } : {}),
    ...(axis === "title" && l.al ? { align: l.al === "l" ? ("left" as const) : ("right" as const) } : {}),
    ...(axis === "title" && (l.dx || l.dy) ? { offset: [l.dx ?? 0, l.dy ?? 0] as [number, number] } : {}),
  };
}

const AXES: readonly AxisKey[] = ["x", "y", "y2"];
const LABEL: Record<AxisKey, (st: Partial<Pick<PlotView, "xAxisLabel" | "yAxisLabel" | "y2AxisLabel">>) => string | undefined> = { x: (st) => st.xAxisLabel, y: (st) => st.yAxisLabel, y2: (st) => st.y2AxisLabel };

/** One text font on the wire: size in POINTS, bold / italic only when set; undefined when the template's font is kept. */
function fontWire(s: AxisLabelStyle | undefined, axis?: AxisKey | "title", label?: string): TitleWire | undefined {
  const e: TitleWire = {
    ...(axis ? lookWire(s, axis, label) : {}),
    ...(s?.size != null && Number.isFinite(s.size) ? { size: annotationSizePt(s.size) } : {}),
    ...(s?.bold ? { bold: true } : {}),
    ...(s?.italic ? { italic: true } : {}),
  };
  return Object.keys(e).length > 0 ? e : undefined;
}

/** The request's `text_fonts`: the legend's and the plot title's font. EVERY layout sends it (a facet grid, an x-break
 *  figure, a page panel and the flat plot), as each draws the title and the legend; `{}` when neither is set. */
export function textFontsWire(st: Pick<PlotView, "legendFont" | "titleFont" | "legendLook"> & Partial<Pick<PlotView, "moreLegends">>, plotted?: readonly number[], plotTitle?: string, withMore = false): Pick<FigureSpec, "text_fonts"> {
  const look = legendLookWire(st.legendLook, plotted, withMore ? st.moreLegends : undefined); // `withMore`: a layout with one legend (an x break) sends none after it
  const legend = { ...fontWire(st.legendFont), ...look };
  const fonts = { legend: Object.keys(legend).length ? (legend as TextFontWire) : undefined, title: fontWire(st.titleFont, "title", plotTitle) as TextFontWire | undefined };
  return fonts.legend || fonts.title ? { text_fonts: Object.fromEntries(Object.entries(fonts).filter(([, f]) => f)) } : {};
}

/** The request fields for `st`'s axis-title Format and offsets; `{}` when no
 *  title is formatted or moved. */
export function axisTitleWire(st: Pick<PlotView, "axisLabelStyles" | "axisLabelOffsets" | "legendFont" | "titleFont" | "legendLook"> & Partial<Pick<PlotView, "moreLegends" | "xAxisLabel" | "yAxisLabel" | "y2AxisLabel" | "plotTitle">>, plotted?: readonly number[], withMore = false): AxisTitleWire {
  const styles: Partial<Record<AxisKey | "top", TitleWire>> = {};
  const offsets: Partial<Record<AxisKey, [number, number]>> = {};
  for (const axis of AXES) {
    const s = st.axisLabelStyles[axis];
    const entry: TitleWire = {
      ...lookWire(s, axis, LABEL[axis]?.(st)),
      ...(s?.size != null && Number.isFinite(s.size) ? { size: annotationSizePt(s.size) } : {}),
      ...(s?.bold ? { bold: true } : {}),
      ...(s?.italic ? { italic: true } : {}),
    };
    if (Object.keys(entry).length > 0) styles[axis] = entry;
    const o = st.axisLabelOffsets[axis];
    if (o && o.every(Number.isFinite) && (o[0] !== 0 || o[1] !== 0)) offsets[axis] = [o[0], o[1]];
  }
  const top = st.axisLabelStyles.top; // the top X axis' title: family, colour, angle, bold, italic (no size or drag of its own)
  const topEntry: TitleWire = { ...lookWire(top, "x", "top"), ...(top?.bold ? { bold: true } : {}), ...(top?.italic ? { italic: true } : {}) };
  if (Object.keys(topEntry).length > 0) styles.top = topEntry;
  return {
    ...textFontsWire(st, plotted, st.plotTitle, withMore), // the flat plot only: the title's span source rides when it is this title's text
    ...(Object.keys(styles).length > 0 ? { axis_label_styles: styles } : {}),
    ...(Object.keys(offsets).length > 0 ? { axis_label_offsets: offsets } : {}),
  };
}

/** Only the titles' look (no drag, no fonts): what a small-multiples grid and a polar plot take, their titles being drawn once. */
export function axisTitleLookWire(st: Pick<PlotView, "axisLabelStyles"> & Partial<Pick<PlotView, "xAxisLabel" | "yAxisLabel" | "y2AxisLabel">>): Pick<FigureSpec, "axis_label_styles"> {
  const { axis_label_styles } = axisTitleWire({ axisLabelStyles: st.axisLabelStyles ?? {}, axisLabelOffsets: {}, legendFont: undefined, titleFont: undefined, legendLook: undefined, xAxisLabel: st.xAxisLabel, yAxisLabel: st.yAxisLabel, y2AxisLabel: st.y2AxisLabel });
  return axis_label_styles ? { axis_label_styles } : {};
}
