// Reflectometry workspace: the SLD pane. One profile per (spin, sample), with
// its DREAM band when one was estimated, in the colour of the data set it
// belongs to. A tilted or spin-flip fit draws instead the nuclear and magnetic
// SLD, with the magnetisation angle in a short plot below (refl1d's rho, rhoM, thetaM). The key is the chip row above the plot.

import { useId, useMemo } from "react";
import type uPlot from "uplot";

import { linkX } from "../reflectivity/reflFitResiduals";
import SmallUPlot from "../SmallUPlot";
import PlotChips from "./PlotChips";
import { sharedNuclearNote } from "./reflWsMagPlots";
import { anglePanel, sldChips, sldPanel, type WsPlotInput } from "./reflWsPlots";
import PlotBox from "./PlotBox";
import "./reflWsPanes.css";

export default function SldPane({ input }: { input: WsPlotInput | null }) {
  const panel = useMemo(() => (input ? sldPanel(input) : null), [input]);
  const angle = useMemo(() => (input ? anglePanel(input) : null), [input]);
  const chips = useMemo(() => (input ? sldChips(input) : []), [input]);
  // The profile and the angle strip share one depth axis: zooming either zooms both.
  const key = `refl-ws-sld-${useId()}`;
  const link = useMemo(() => {
    const group = new Set<uPlot>();
    return { key, group, onScale: linkX(group) };
  }, [key]);
  const same = input ? sharedNuclearNote(input) : null;
  if (!input || !panel) {
    return (
      <div className="qzk-wsp" aria-label="SLD profiles">
        <div className="qzk-wsp-empty">Run the fit to see the SLD profile here.</div>
      </div>
    );
  }
  return (
    <div className="qzk-wsp" aria-label="SLD profiles">
      <PlotChips chips={chips} label="Profiles" />
      <PlotBox testId="ws-sld-plot" kind="sld" share={1} fallback={300}>
        {(h) => <SmallUPlot payload={panel.payload} label="SLD profile" height={h} compact looks={panel.looks} bands={panel.bands} link={angle ? link : undefined} />}
      </PlotBox>
      {angle && (
        <PlotBox testId="ws-angle-plot" kind="angle" share={0.5} fallback={100}>
          {(h) => <SmallUPlot payload={angle.payload} label="magnetisation angle" height={h} compact looks={angle.looks} bands={angle.bands} link={link} />}
        </PlotBox>
      )}
      {same && <div className="qzk-wsp-note" role="note">{same}</div>}
      {input.bandsNotDrawn && <div className="qzk-wsp-note">Uncertainty bands are not drawn on the nuclear and magnetic profiles.</div>}
      {input.sldBands.length > 0 && <div className="qzk-wsp-note">Shaded: 68% and 95% ranges.</div>}
    </div>
  );
}
