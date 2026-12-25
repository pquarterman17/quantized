// Reflectometry workspace: the R(Q) pane. Every data set on one log-R plot,
// set k drawn at x10^-k with its fit (and DREAM band) scaled with it, and the
// residual strip always under it on the same Q axis (a Q zoom in either plot
// zooms both). The key is the chip row above the plots; nothing floats over a
// plot. Pure view: the payloads come from reflWsPlots.ts.

import { useId, useMemo } from "react";
import type uPlot from "uplot";

import HelpButton from "../../primitives/HelpButton";
import { sup } from "../../../lib/autoTickValues";
import SmallUPlot from "../SmallUPlot";
import { labelMargin } from "../smallUPlotExtras";
import { linkX, RESIDUAL_MEANING } from "../reflectivity/reflFitResiduals";
import PlotChips from "./PlotChips";
import { residualPanel, rChips, rPanel, type WsPlotInput } from "./reflWsPlots";
import PlotBox from "./PlotBox";
import { dataSetsOf } from "../../../lib/reflDataSets";
import "./reflWsPanes.css";

/** "6", "3×10⁴": the strip spacing as a short number. */
/** The band left of the plot area (tick labels and the title), px, the same in R(Q) and its residuals. */
const Y_BAND = 62;

export function offsetText(step: number): string {
  if (step >= 1000 || step < 0.01) {
    const e = Math.floor(Math.log10(step));
    const m = Number((step / Math.pow(10, e)).toPrecision(2));
    return `${m}×10${sup(e)}`;
  }
  return String(Number(step.toPrecision(3)));
}

export default function PlotsPane({ input }: { input: WsPlotInput | null }) {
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
      <div className="qzk-wsp" aria-label="reflectivity plots">
        <div className="qzk-wsp-empty">Run the fit to see the data and the model here.</div>
      </div>
    );
  }
  const strip = res?.panel;
  // The two plots share the Q axis, so they share the plot area: the same left band and the same right margin (the curve names).
  const margin = Math.max(14, labelMargin(r.labels ?? []));
  // Why there is no model or no residuals under the data: said in a sentence, never an older fit drawn in its place.
  const why = input.notDrawn ? `The model is not drawn: ${input.notDrawn}` : input.modelOnly ? "No data is chosen, so there are no residuals." : null;
  const several = dataSetsOf(input.curves).length > 1;
  return (
    <div className="qzk-wsp" aria-label="reflectivity plots">
      <div className="qzk-wsp-head-row">
        <PlotChips chips={chips} label="Data sets" compact />
        {strip && (
          <div className="qzk-wsp-head qzk-wsp-resnote">
            <span className="qzk-wsp-chip" title={`Residual ${RESIDUAL_MEANING[input.weighting]} in ${strip.unit}${several ? `; each data set is shifted down by ${strip.step} ${strip.unit}` : ""}.`} data-testid="ws-residual-chip">
              residual {strip.unit}{several ? ` · offset ${offsetText(strip.step)}` : ""}
            </span>
            <HelpButton topic="refl-plots" label="the graphs" />
          </div>
        )}
      </div>
      <PlotBox testId="ws-r-plot" kind="r" share={2} fallback={300}>
        {(h) => <SmallUPlot payload={r.payload} label="data and model" height={h} yLog link={link} compact bareX={!!strip} yAxisSize={Y_BAND} rightPad={margin} looks={r.looks} bands={r.bands} edgeLabels={r.labels} />}
      </PlotBox>
      {strip ? (
        <PlotBox testId="ws-residual-plot" kind="residual" share={1} fallback={150}>
          {(h) => (
            <SmallUPlot
              payload={strip.payload}
              label="residuals"
              height={h}
              link={link}
              compact
              yAxisSize={Y_BAND}
              rightPad={margin}
              yAxisLabel={strip.unit}
              looks={strip.looks}
              refLines={strip.refLines}
              yTicks={strip.yTicks}
              yRange={strip.yRange}
            />
          )}
        </PlotBox>
      ) : (
        (why ?? res?.note) && (
          <div className="qzk-wsp-note" role="note" data-testid="ws-plot-note">
            {why ?? res?.note}
          </div>
        )
      )}
    </div>
  );
}
