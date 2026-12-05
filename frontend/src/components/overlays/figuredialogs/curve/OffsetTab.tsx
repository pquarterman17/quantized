// Plot details > Offset: an offset and a factor of this curve in X and in Y (Origin's Offset tab), over the popup's draft. The curve is DRAWN at
// `value * factor + offset` (on a log axis, `value * factor * 10^offset`, the offset in decades); the data, the cursor read-out, fits, statistics
// and "export plotted data" keep the true values. Where the offset cannot apply the fields are disabled WITH the reason. Rules: `lib/curveOffsets.ts`.

import { fillsBetween, offsetInCharge, offsetViewRefusal, ownsEnds, xPartRefusal } from "../../../../lib/curveOffsets";
import { topXCurveRefusal } from "../../../../lib/topXReasons";
import { timeKindAt } from "../../../../lib/plotXTime";
import { useActiveDataset, useApp } from "../../../../store/useApp";
import BufferedNumberField from "../../../primitives/BufferedNumberField";
import type { CurveTabProps } from "./curveTabProps";
import { tabRow } from "./curveTabProps";

const FIELDS = [
  ["x", "X offset", "X factor", "xOffset", "xFactor"],
  ["y", "Y offset", "Y factor", "yOffset", "yFactor"],
] as const;

export default function OffsetTab({ channel, style, setSeriesStyle }: CurveTabProps) {
  const v = useApp((s) => s);
  const log = { x: v.xScale === "log", y: (v.y2Keys?.includes(channel) ? (v.y2Scale ?? v.yScale) : v.yScale) === "log" };
  const ds = useActiveDataset();
  // A date or time-of-day axis counts in seconds: its offset is a number of seconds, and a factor has no meaning there.
  const timed = { x: !!ds && !!timeKindAt(ds.data, ds.columnProps, v.xKey ?? -1), y: !!ds && !!timeKindAt(ds.data, ds.columnProps, channel) };
  const charge = offsetInCharge(v, style);
  const refusal = offsetViewRefusal(v);
  const why = refusal ?? (v.waterfall !== 0 || v.waterfallDx !== 0 ? "The waterfall is in charge: set its offsets to 0 to move this curve on its own." : null);
  const arrows = ownsEnds(style) ? "An arrow curve reads its end columns as they are: it takes no offset or factor." : null;
  const fills = fillsBetween(v.seriesStyles, Object.keys(v.seriesStyles).map(Number)) ? "A curve filled against another column keeps its X: an X offset would split the fill." : null;
  const topWhy = topXCurveRefusal(v, channel);
  const onTop = !!style.topX && !topWhy;
  const yWhy = arrows ?? why ?? (charge ? "The SIMS decade offset of this curve is in charge of its Y." : null);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }} role="group" aria-label="Offset and factor">
      {FIELDS.map(([axis, offLabel, facLabel, offKey, facKey]) => {
        const off = arrows ?? why ?? (axis === "y" ? yWhy : onTop ? "This curve reads its X on the top X axis: its own X offset and factor are not used." : xPartRefusal(v.y2Keys) ?? fills);
        return (
          <div key={axis} style={tabRow}>
            <label className="qzk-ds-meta">{offLabel}</label>
            <BufferedNumberField
              aria-label={offLabel} width={80} value={style[offKey]} disabled={!!off}
              title={off ?? (log[axis] ? "Shift this curve by this many decades (a multiple of 10 per decade)" : timed[axis] ? "Shift this curve by this many seconds" : "Shift this curve by this much, in data units")}
              unit={log[axis] ? "decades" : timed[axis] ? "seconds" : undefined} onValue={(n) => setSeriesStyle(channel, { [offKey]: n || undefined })}
            />
            <label className="qzk-ds-meta">{facLabel}</label>
            <BufferedNumberField
              aria-label={facLabel} width={80} value={style[facKey]} disabled={!!off || timed[axis]} placeholder="1"
              title={off ?? (timed[axis] ? "A factor has no meaning on a date or time axis: use the offset, in seconds" : "Multiply this curve by this factor (a negative factor flips it); not zero")}
              onValue={(n) => setSeriesStyle(channel, { [facKey]: n === 0 || n === 1 ? undefined : n })}
            />
          </div>
        );
      })}
      <div style={tabRow}>
        <label className="qzk-ds-meta" title={topWhy ?? "Read this curve's X on the second (top) X axis: its points are placed by the top axis' scale"}>
          <input type="checkbox" aria-label="Top X axis" checked={!!style.topX} disabled={!!topWhy && !style.topX} onChange={(e) => setSeriesStyle(channel, { topX: e.target.checked || undefined })} /> Top X axis
        </label>
        {topWhy && <span className="qzk-ds-meta">{topWhy}</span>}
      </div>
      <div className="qzk-ds-meta">
        {why ?? yWhy ?? xPartRefusal(v.y2Keys) ?? fills ?? "Only the drawing moves: the data, the cursor read-out, fits and statistics keep the true values. An X offset hides analysis curves (fit, baseline, peaks) and needs a sheet with one X column."}
      </div>
    </div>
  );
}
