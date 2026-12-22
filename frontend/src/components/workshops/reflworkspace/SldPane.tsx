// Reflectometry workspace: the SLD pane. Against the distance from the substrate surface: the nuclear SLD on the left
// axis, the magnetic SLD of every data set on its own right axis (the chosen data set's line heavier), the angle in a short
// plot below for a tilted or spin-flip fit, and under the profile the sample strip on the same depth axis. A key is the chip
// row above the plot. Clicking a layer in the strip, on the profile or in the table selects it in all three.

import { useCallback, useId, useMemo, useState } from "react";
import type uPlot from "uplot";

import { MAG_UNITS, MAG_UNIT_LABEL, MAG_UNIT_NAME, type MagUnit } from "../../../lib/reflMagUnit";
import { linkX } from "../reflectivity/reflFitResiduals";
import SmallUPlot, { type PlotFrame, type Shade } from "../SmallUPlot";
import PlotChips from "./PlotChips";
import SampleStrip from "./SampleStrip";
import { sharedNuclearNote } from "./reflWsMagPlots";
import { anglePanel, sldChips, sldPanel, type WsPlotInput } from "./reflWsPlots";
import type { StripPair } from "./useReflWsStrip";
import PlotBox from "./PlotBox";
import "./reflWsPanes.css";

export interface SldPaneProps {
  input: WsPlotInput | null;
  /** The stack the strip draws, or null. */
  strips?: StripPair | null;
  selectedLayerId?: string | null;
  onSelectLayer?: (id: string) => void;
  /** The chosen data set's sample id. */
  chosen?: string;
  unit?: MagUnit;
  onUnit?: (unit: MagUnit) => void;
}

const sameFrame = (a: PlotFrame | null, b: PlotFrame): boolean => a !== null && a.left === b.left && a.width === b.width && a.min === b.min && a.max === b.max && a.top === b.top && a.height === b.height;

const NOOP = (): void => undefined;

export default function SldPane({ input, strips = null, selectedLayerId = null, onSelectLayer = NOOP, chosen = "S1", unit = "sld", onUnit = NOOP }: SldPaneProps) {
  const view = useMemo(() => ({ chosen, unit }), [chosen, unit]);
  const panel = useMemo(() => (input ? sldPanel(input, view) : null), [input, view]);
  const angle = useMemo(() => (input ? anglePanel(input) : null), [input]);
  const chips = useMemo(() => (input ? sldChips(input, view) : []), [input, view]);
  // The profile and the angle strip share one depth axis: zooming either zooms both.
  const key = `refl-ws-sld-${useId()}`;
  const link = useMemo(() => {
    const group = new Set<uPlot>();
    return { key, group, onScale: linkX(group) };
  }, [key]);
  const [frame, setFrame] = useState<PlotFrame | null>(null);
  const onFrame = useCallback((f: PlotFrame) => setFrame((was) => (sameFrame(was, f) ? was : f)), []);
  const first = strips?.first ?? null;
  const shades = useMemo<Shade[]>(() => (first && selectedLayerId ? first.layers.filter((l) => l.layerId === selectedLayerId).map((l) => ({ from: l.from, to: l.to })) : []), [first, selectedLayerId]);
  const onPickX = useCallback(
    (x: number) => {
      const hit = first?.layers.find((l) => x >= l.from && x < l.to);
      if (hit) onSelectLayer(hit.layerId);
    },
    [first, onSelectLayer],
  );
  const same = input ? sharedNuclearNote(input) : null;
  if (!input || !panel) {
    return (
      <div className="qzk-wsp" aria-label="SLD profiles">
        <div className="qzk-wsp-empty">Run the fit to see the SLD profile here.</div>
      </div>
    );
  }
  const magnetic = panel.y2Title !== undefined;
  return (
    <div className="qzk-wsp" aria-label="SLD profiles">
      <div className="qzk-wsp-head-row">
        <PlotChips chips={chips} label="Profiles" />
        {magnetic && (
          <label className="qzk-wsp-unit" title="The unit the magnetic SLD is shown in.">
            <span>Unit</span>
            <select className="qz-select" value={unit} aria-label="Magnetic SLD unit" onChange={(e) => onUnit(e.target.value as MagUnit)}>
              {MAG_UNITS.map((u) => (
                <option key={u} value={u} title={MAG_UNIT_NAME[u]}>
                  {MAG_UNIT_LABEL[u]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <PlotBox testId="ws-sld-plot" share={1} kind="sld" fallback={300}>
        {(h) => (
          <SmallUPlot
            payload={panel.payload}
            label="SLD profile"
            height={h}
            compact
            looks={panel.looks}
            bands={panel.bands}
            link={angle ? link : undefined}
            y2Title={panel.y2Title}
            y2Range={panel.y2Range}
            yAxisLabel={panel.payload.yTitle}
            onFrame={onFrame}
            shades={shades}
            onPickX={first ? onPickX : undefined}
          />
        )}
      </PlotBox>
      {first && <SampleStrip strip={first} second={strips?.second ?? null} frame={frame} selectedId={selectedLayerId} onSelect={onSelectLayer} />}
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
