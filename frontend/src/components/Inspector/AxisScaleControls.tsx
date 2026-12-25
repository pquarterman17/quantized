// Inspector control: X/Y axis scale (MAIN #12) — Linear/Log/Reciprocal, a
// 3-way pick replacing the old plain "Log X/Y axis" checkboxes. Lives in the
// Axes card, alongside AxisLimits/TickFormat. "Reciprocal" positions by 1/x
// (uPlot custom distr) while tick labels stay in the original data units —
// see lib/uplotOpts.ts's reciprocalTransform/reciprocalAxisSplits for the
// screen-side math and calc/figure_scale.py for the matplotlib export
// counterpart.

import { useApp } from "../../store/useApp";
import { Select } from "../primitives";
import { useAxisScaleChoice } from "../../store/axisScaleChoice";

export default function AxisScaleControls() {
  const x = useAxisScaleChoice("x");
  const y = useAxisScaleChoice("y");
  const xReversed = useApp((s) => s.xReversed);
  const recordHistory = useApp((s) => s.recordHistory);
  // Reverse X (IR wavenumber convention, `PlotView.xReversed`) is written here,
  // in the lazy Inspector, not through an eager store action (the ChannelsCard
  // precedent): one history entry, then the live view field.
  const setXReversed = (v: boolean) => {
    recordHistory("reverse x axis");
    useApp.setState({ xReversed: v });
  };

  return (
    <>
      <label className="qzk-field-lbl">
        X scale
        <Select
          options={x.options}
          value={x.value}
          onChange={(e) => x.set(e.target.value)}
        />
      </label>
      <label className="qz-check" title="Draw x from high to low, as IR spectra are read.">
        <input type="checkbox" checked={xReversed} onChange={(e) => setXReversed(e.target.checked)} />
        Reverse X
      </label>
      <label className="qzk-field-lbl" style={{ marginTop: 2 }}>
        Y scale
        <Select
          options={y.options}
          value={y.value}
          onChange={(e) => y.set(e.target.value)}
        />
      </label>
    </>
  );
}
