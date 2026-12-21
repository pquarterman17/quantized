// Reflectometry workspace: the SLD pane. One profile per (spin, sample), with
// its DREAM band when one was estimated, in the colour of the data set it
// belongs to. The key is the chip row above the plot.

import { useMemo } from "react";

import SmallUPlot from "../SmallUPlot";
import PlotChips from "./PlotChips";
import { sldChips, sldPanel, type WsPlotInput } from "./reflWsPlots";
import { usePaneBox } from "./usePaneBox";
import "./reflWsPanes.css";

export default function SldPane({ input }: { input: WsPlotInput | null }) {
  const [ref, box] = usePaneBox({ width: 360, height: 400 });
  const panel = useMemo(() => (input ? sldPanel(input) : null), [input]);
  const chips = useMemo(() => (input ? sldChips(input) : []), [input]);
  if (!input || !panel) {
    return (
      <div className="qzk-wsp" ref={ref} aria-label="SLD profiles">
        <div className="qzk-wsp-empty">Run the fit to see the SLD profile here.</div>
      </div>
    );
  }
  return (
    <div className="qzk-wsp" ref={ref} aria-label="SLD profiles">
      <PlotChips chips={chips} label="Profiles" />
      <div className="qzk-wsp-plot" data-testid="ws-sld-plot">
        <SmallUPlot payload={panel.payload} label="SLD profile" height={Math.max(180, box.height - 70)} compact looks={panel.looks} bands={panel.bands} />
      </div>
      {input.sldBands.length > 0 && <div className="qzk-wsp-note">Shaded: the 68% and 95% ranges from the uncertainty estimate.</div>}
    </div>
  );
}
