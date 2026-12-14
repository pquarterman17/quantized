// Plot details > Fill and bars: fill under or between curves, colour by a
// column, row states, and bars (including a floating bar, which also edits the
// series above: the draft takes both writes and Apply commits them as one step).

import type { SeriesStyle } from "../../../../lib/types";
import SeriesBarLookControls from "../../../Inspector/SeriesBarLookControls";
import SeriesBarsControl from "../../../Inspector/SeriesBarsControl";
import SeriesBarValueControls from "../../../Inspector/SeriesBarValueControls";
import SeriesStackControls from "../../../Inspector/SeriesStackControls";
import SeriesFillColorControls from "../../../Inspector/SeriesFillColorControls";
import type { CurveTabProps } from "./curveTabProps";
import HistogramBlock from "./HistogramBlock";

export default function FillBarsTab({
  channel, style, setSeriesStyle, ctx, aboveStyle, styles,
}: CurveTabProps & { aboveStyle?: SeriesStyle; styles?: Record<number, SeriesStyle> }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <SeriesFillColorControls channel={channel} style={style} labels={ctx.labels} setSeriesStyle={setSeriesStyle} nextChannel={ctx.next} />
      <SeriesBarsControl channel={channel} style={style} setSeriesStyle={setSeriesStyle} above={ctx.above} aboveStyle={aboveStyle} styles={styles} />
      <SeriesStackControls channel={channel} style={style} styles={styles ?? {}} setSeriesStyle={setSeriesStyle} />
      <SeriesBarValueControls channel={channel} style={style} styles={styles ?? {}} setSeriesStyle={setSeriesStyle} />
      <SeriesBarLookControls channel={channel} style={style} setSeriesStyle={setSeriesStyle} />
      <HistogramBlock channel={channel} style={style} setSeriesStyle={setSeriesStyle} />
    </div>
  );
}
