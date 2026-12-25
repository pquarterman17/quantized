// "Fill under the curves" for a waterfall or a stack of curves (Origin hides the curves behind the ones in front): one switch under the
// waterfall fields. Off by default. Where the view cannot take it the switch is disabled WITH the reason (`lib/waterfallFill.fillRefusal`);
// with nothing to hide behind (no waterfall, no curve offset) it says so. The canvas and the export draw the same (lib/uplotWaterfallFill.ts,
// calc/figure_waterfall_fill.py).

import { effectiveChannels } from "../../lib/plotdata";
import { fillHasStack, fillRefusal } from "../../lib/waterfallFill";
import { useActiveDataset, useApp } from "../../store/useApp";
import { Checkbox } from "../primitives/Checkbox";

export default function WaterfallFillRow() {
  const v = useApp((s) => s);
  const ds = useActiveDataset();
  const plotted = ds ? effectiveChannels(ds.data, v.yKeys, v.xKey, ds.channelRoles, v.seriesOrder) : [];
  const refusal = fillRefusal(v, plotted);
  const idle = !fillHasStack(v);
  const why = refusal ? `Not available: ${refusal}.` : idle ? "Nothing is stacked yet: set the waterfall or stack the curves." : null;
  return (
    <div style={{ marginTop: 6 }}>
      <Checkbox
        checked={!!v.waterfallFill}
        disabled={!!refusal}
        title="Fill under each curve in the graph's background, down to the bottom of the graph, so a curve hides the ones behind it (the first curve is in front)"
        onChange={(on) => {
          v.recordHistory("waterfall fill"); // one undo step
          useApp.setState({ waterfallFill: on || undefined });
        }}
      >
        Fill under the curves
      </Checkbox>
      {why && <div className="qzk-helptext">{why}</div>}
    </div>
  );
}
