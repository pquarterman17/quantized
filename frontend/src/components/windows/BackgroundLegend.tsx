// The UNFOCUSED plot window's legend (gap audit 2 #3). Before this, a
// background window drew no legend at all, so tiling two windows made the
// same graph look different depending on focus — and different from its own
// export. This is the read-only twin of `Stage/PlotLegend`: the same rows,
// swatches (`legendRowStyle`), title, waterfall order, colour scales and box
// placement (`legendBoxStyle` + the corner class / auto corner), fed from the
// window's OWN `PlotView` instead of the live singleton store. No handlers:
// the window is a live preview, and the first press on it focuses it
// (`PlotWindowFrame`), swapping in the interactive legend.

import { useEffect, useMemo, type CSSProperties, type ReactNode } from "react";

import { colorScaleLegendEntries, type ColorScatterSpec } from "../../lib/colorscatter";
import { legendNonCurves } from "../../lib/legendCurves";
import type { PlotSeriesSpec } from "../../lib/plotdata";
import type { PlotView } from "../../lib/plotview";
import { SERIES_VARS, type SeriesCycle } from "../../lib/seriesStyleCycle";
import type { Dataset, DefaultTrace, SeriesStyle } from "../../lib/types";
import { withUnit } from "../../lib/uplotOpts";
import { waterfallLegendOrder } from "../../lib/waterfallOffset";
import { RichText } from "../primitives";
import { lazyRegion } from "../../lib/lazyRegion";
import ColorScaleChip from "../Stage/ColorScaleChip";
import LegendSample from "../Stage/LegendSample";
import { loadMarks, marks, marksPending, useMarksVersion } from "../../lib/marksLoader";
import { CHANNEL_DND, encodeChannelDrag } from "../../lib/dragaxis";
import { beginLegendDrag, endLegendDrag } from "../../lib/legendDrag";
import { legendRowStyle } from "../Stage/legendRowStyle";
import { legendBoxStyle } from "../Stage/useLegendBox";

const MoreLegends = lazyRegion(() => import("../Stage/MoreLegends"), "More legends");

export interface BackgroundLegendProps {
  dataset: Dataset;
  view: PlotView;
  series: PlotSeriesSpec[];
  styleList?: (SeriesStyle | undefined)[];
  labels?: (string | undefined)[];
  seriesCycle?: SeriesCycle;
  plotted: number[];
  hidden?: boolean[];
  colorByColumns?: Map<number, ColorScatterSpec>;
  isDarkBg: boolean;
  inkColor?: string;
  defaultTrace?: DefaultTrace;
  staggeredRows: number;
  rowShift?: readonly number[]; // the display payload's `yShift` (see PlotLegend)
  /** A panel of a facet grid or an axis break: one legend per panel, so no legend after the first. */
  noMore?: boolean;
  /** A polar plot: an auto legend stands beside the circle (`PlotLegend`'s `polar`). */
  polar?: boolean;
  /** The window this legend is in: its rows start a drag from here (onto another window, which takes the curve) without the window being focused first. */
  windowId?: string;
}

export default function BackgroundLegend({
  dataset, view, series, styleList, labels, seriesCycle, plotted, hidden, colorByColumns,
  isDarkBg, inkColor, defaultTrace, staggeredRows, rowShift, noMore, polar, windowId,
}: BackgroundLegendProps) {
  const nonCurves = useMemo(() => legendNonCurves(dataset, view.errKeys), [dataset, view.errKeys]);
  // The box look and rows, as the live legend reads them (through the marks chunk a view with a look loads).
  useMarksVersion();
  const lm = marks();
  const look = lm?.readLegendLook(view.legendLook);
  useEffect(() => { if (view.legendLook && !marks()) void loadMarks(); }, [view.legendLook]);
  const omitted = (i: number): boolean =>
    (!!lm && lm.legendRowLeftOut(look, plotted, i)) || ((hidden?.[i] ?? false) && (view.legendStatic || (i < plotted.length && nonCurves.has(plotted[i]))));
  const legendTitle = view.legendTitle?.trim() || null;
  const colorScales =
    colorByColumns && colorByColumns.size > 0 ? colorScaleLegendEntries(dataset.data, colorByColumns) : [];
  const defaultLabel = (s: PlotSeriesSpec) => s.legend ?? withUnit(s.label, s.unit);
  const rowText = (s: PlotSeriesSpec, i: number) =>
    i < plotted.length ? (labels?.[i] ?? view.seriesLabels[plotted[i]] ?? defaultLabel(s)) : defaultLabel(s);
  const anyRow = series.some((s, i) => rowText(s, i) !== "" && !omitted(i));
  const cols = (rows: ReactNode[]): ReactNode => (lm ? lm.inColumns(look, rows) : rows); // the rows in columns when the legend look asks
  const more = view.moreLegends?.length && !noMore ? <MoreLegends legends={view.moreLegends} series={series} styleList={styleList} labels={labels} seriesCycle={seriesCycle} plotted={plotted} hidden={hidden} isDarkBg={isDarkBg} inkColor={inkColor} defaultTrace={defaultTrace} font={view.legendFont} seriesLabels={view.seriesLabels} interactive={false} /> : null;
  if (!anyRow && !legendTitle && colorScales.length === 0) return more;
  if (view.legendLook && marksPending()) return null;
  const visibleCount = plotted.filter((c) => !view.hiddenChannels.includes(c)).length;
  const pos = view.legendPos === "auto" && (polar || visibleCount > SERIES_VARS.length) ? "out" : view.legendPos;
  const isFree = !!view.legendFrameXY || !!view.legendXY;
  return (
    <>
    <div
      className={`qzk-glass qzk-legend ${isFree ? "" : pos}${view.legendFont?.bold ? " fb" : ""}${view.legendFont?.italic ? " fi" : ""}`}
      style={{ ...legendBoxStyle(view.legendFrameXY, view.legendXY, view.legendSize), ...lm?.legendLookCss(look), "--lg-fs": view.legendFont?.size && `${view.legendFont.size}px` } as CSSProperties}
      role="group"
      aria-label="Plot legend"
    >
      <div className="qzk-legend-content">
        {legendTitle ? (
          <div className="it qzk-legend-title">
            <RichText text={legendTitle} />
          </div>
        ) : null}
        {cols((lm ? lm.legendRowOrder(look, plotted, waterfallLegendOrder(series.length, staggeredRows, rowShift)) : waterfallLegendOrder(series.length, staggeredRows, rowShift)).map((i) => {
          const s = series[i];
          if (omitted(i)) return null;
          const text = rowText(s, i);
          if (text === "") return null;
          const { swatch, sample } = legendRowStyle(s, i, styleList, seriesCycle, isDarkBg, inkColor);
          const isHidden = hidden?.[i] ?? false;
          const channel = i < plotted.length ? plotted[i] : -1;
          const draggable = !!windowId && channel >= 0 && !view.legendStatic && !polar;
          return (
            <div
              className="it"
              key={s.label}
              draggable={draggable}
              onDragStart={draggable ? (e) => {
                e.dataTransfer.setData(CHANNEL_DND, encodeChannelDrag({ datasetId: dataset.id, channel }));
                e.dataTransfer.effectAllowed = "copyMove";
                beginLegendDrag({ datasetId: dataset.id, channel, windowId, plotted, flip: false });
              } : undefined}
              onDragEnd={draggable ? endLegendDrag : undefined}
              style={{ opacity: isHidden ? 0.4 : 1, textDecoration: isHidden ? "line-through" : "none" }}
            >
              <span className="qzk-legend-toggle">
                <LegendSample color={swatch} style={sample} defaultTrace={defaultTrace} filled={s.selected} lenEm={look?.swatch} />
                <span className="qzk-legend-label" title={text}>{(i < plotted.length && lm?.legendRowRich(look, plotted[i], text)) || <RichText text={text} />}</span>
              </span>
            </div>
          );
        }))}
        {colorScales.map((cs, i) => (
          <ColorScaleChip key={`cbar-${i}`} scale={cs} />
        ))}
      </div>
    </div>
    {more}
    </>
  );
}
