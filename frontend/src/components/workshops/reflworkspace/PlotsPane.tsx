// Reflectometry workspace: the R(Q) pane. Every data set on one log-R plot,
// set k drawn at x10^-k with its fit (and DREAM band) scaled with it, and the
// residual strip always under it on the same Q axis (a Q zoom in either plot
// zooms both). The key is the chip row above the plots; nothing floats over a
// plot. Pure view: the payloads come from reflWsPlots.ts.

import { useId, useMemo } from "react";
import type uPlot from "uplot";

import SmallUPlot from "../SmallUPlot";
import { linkX, RESIDUAL_MEANING } from "../reflectivity/reflFitResiduals";
import PlotChips from "./PlotChips";
import { residualPanel, rChips, rPanel, type WsPlotInput } from "./reflWsPlots";
import { usePaneBox } from "./usePaneBox";
import "./reflWsPanes.css";

const CHROME = 78; // chip row, caption and gaps (px)

export default function PlotsPane({ input }: { input: WsPlotInput | null }) {
  const [ref, box] = usePaneBox({ width: 700, height: 520 });
  const key = `refl-ws-${useId()}`;
  const link = useMemo(() => {
    const group = new Set<uPlot>();
    return { key, group, onScale: linkX(group) };
  }, [key]);
  const r = useMemo(() => (input ? rPanel(input) : null), [input]);
  const res = useMemo(() => (input ? residualPanel(input) : null), [input]);
  const chips = useMemo(() => (input ? rChips(input) : []), [input]);

  if (!input || !r) {
    return (
      <div className="qzk-wsp" ref={ref} aria-label="reflectivity plots">
        <div className="qzk-wsp-empty">Run the fit to see the data and the model here.</div>
      </div>
    );
  }
  const avail = Math.max(240, box.height - CHROME);
  const resH = Math.max(110, Math.round(avail * 0.34));
  const rH = Math.max(150, avail - resH);
  const strip = res?.panel;
  return (
    <div className="qzk-wsp" ref={ref} aria-label="reflectivity plots">
      <PlotChips chips={chips} label="Data sets" />
      <div className="qzk-wsp-plot" data-testid="ws-r-plot">
        <SmallUPlot payload={r.payload} label="data and model" height={rH} yLog link={link} compact looks={r.looks} bands={r.bands} />
      </div>
      {strip ? (
        <div className="qzk-wsp-plot" data-testid="ws-residual-plot">
          <SmallUPlot
            payload={strip.payload}
            label="residuals"
            height={resH}
            link={link}
            compact
            looks={strip.looks}
            refLines={strip.refLines}
            yTicks={strip.yTicks}
            yRange={strip.yRange}
          />
        </div>
      ) : (
        (input.preview ? "The residuals appear after a fit." : res?.note) && (
          <div className="qzk-wsp-note" role="note">
            {input.preview ? "The residuals appear after a fit." : res?.note}
          </div>
        )
      )}
      <div className="qzk-wsp-note">
        {strip
          ? `Residual ${RESIDUAL_MEANING[input.weighting]} in ${strip.unit}; each set is shifted by ${strip.step} ${strip.unit}, zero lines marked.`
          : null}
      </div>
    </div>
  );
}
