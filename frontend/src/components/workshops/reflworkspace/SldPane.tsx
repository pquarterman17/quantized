// Reflectometry workspace: the SLD pane. Against the distance from the substrate surface: the nuclear SLD on the left
// axis, the magnetic SLD of every data set on its own right axis (the chosen data set's line heavier), the angle in a short
// plot below for a tilted or spin-flip fit, and under the profile the sample strip on the same depth axis. A key is the chip
// row above the plot. Clicking a layer in the strip, on the profile or in the table selects it in all three.

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type uPlot from "uplot";

import { MAG_UNITS, MAG_UNIT_LABEL, MAG_UNIT_NAME, type MagUnit } from "../../../lib/reflMagUnit";
import { linkX } from "../reflectivity/reflFitResiduals";
import SmallUPlot, { type PlotFrame, type Shade } from "../SmallUPlot";
import PlotChips from "./PlotChips";
import SldHandles from "./SldHandles";
import { useReflDrag } from "./reflWsDragState";
import type { SampleId, WsModel } from "./reflWsTypes";
import SampleStrip from "./SampleStrip";
import { sharedNuclearNote } from "./reflWsMagPlots";
import HelpButton from "../../primitives/HelpButton";
import { anglePanel, constantAngle, sldChips, sldPanel, type WsPlotInput } from "./reflWsPlots";
import type { StripPair } from "./useReflWsStrip";
import PlotBox from "./PlotBox";
import "./reflWsPanes.css";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN } from "../../../lib/glyphPaths";
import { CHEVRON_UP } from "../../../lib/glyphPathsPanels";

export interface SldPaneProps {
  input: WsPlotInput | null;
  /** The stack the strip draws, or null. */
  strips?: StripPair | null;
  selectedLayerId?: string | null;
  onSelectLayer?: (id: string) => void;
  /** The chosen data set's sample id. */
  chosen?: SampleId;
  unit?: MagUnit;
  onUnit?: (unit: MagUnit) => void;
  /** The model the selected layer's handles change: given only while the plots show the current model (not an older saved fit). */
  model?: WsModel | null;
}

const sameRange = (a: readonly [number, number] | undefined, b: readonly [number, number] | undefined): boolean => a?.[0] === b?.[0] && a?.[1] === b?.[1];
const sameFrame = (a: PlotFrame | null, b: PlotFrame): boolean => a !== null && a.left === b.left && a.width === b.width && a.right === b.right && a.min === b.min && a.max === b.max && a.top === b.top && a.height === b.height && sameRange(a.y, b.y) && sameRange(a.y2, b.y2);

const NOOP = (): void => undefined;


export default function SldPane({ input, strips = null, selectedLayerId = null, onSelectLayer = NOOP, chosen = "S1" as SampleId, unit = "sld", onUnit = NOOP, model = null }: SldPaneProps) {
  const frozen = useReflDrag((s) => s.frozen);
  const readout = useReflDrag((s) => s.readout);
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
  const [angleOpen, setAngleOpen] = useState(false);
  // Where the panes are too short for all of it (a dragged divider, a small window) the strip that was asked for is scrolled to.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (angleOpen) root.current?.querySelector('[data-testid="ws-angle-plot"]')?.scrollIntoView?.({ block: "nearest" });
  }, [angleOpen]);
  const flatAngle = useMemo(() => (input ? constantAngle(input) : undefined), [input]);
  const [frame, setFrame] = useState<PlotFrame | null>(null);
  const onFrame = useCallback((f: PlotFrame) => setFrame((was) => (sameFrame(was, f) ? was : f)), []);
  const first = strips?.first ?? null;
  // The strip is made anew whenever the model changes; the plot is rebuilt only when what it shades has moved.
  const spans = JSON.stringify(first && selectedLayerId ? first.layers.filter((l) => l.layerId === selectedLayerId).map((l) => ({ from: l.from, to: l.to })) : []);
  // JSON has no Infinity: the open side of the substrate and of the ambient comes back as null.
  const shades = useMemo(() => (JSON.parse(spans) as { from: number | null; to: number | null }[]).map((s): Shade => ({ from: s.from ?? -Infinity, to: s.to ?? Infinity })), [spans]);
  const pick = useRef<(x: number) => void>(NOOP);
  pick.current = (x) => {
    const hit = first?.layers.find((l) => x >= l.from && x < l.to);
    if (hit) onSelectLayer(hit.layerId);
  };
  const onPickX = useCallback((x: number) => pick.current(x), []);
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
    <div className="qzk-wsp" aria-label="SLD profiles" ref={root}>
      <div className="qzk-wsp-head-row">
        <PlotChips chips={chips} label="Profiles" short />
        {angle && flatAngle !== undefined && flatAngle !== null && (
          <span className="qzk-wsp-angle" data-testid="ws-angle-note" title={`Magnetisation angle: ${flatAngle}° in every magnetic layer.${same ? ` ${same}` : ""}`}>
            angle {flatAngle}° <HelpButton topic="refl-angle" label="the magnetisation angle" />
          </span>
        )}
        {angle && flatAngle === undefined && (
          <button type="button" className="qzk-wsp-angle qzk-wsp-angle-btn" aria-expanded={angleOpen} aria-label="Magnetisation angle along the depth" title={`Show the magnetisation angle along the depth.${same ? ` ${same}` : ""}`} onClick={() => setAngleOpen((o) => !o)}>
            angle {angleOpen ? <Icon d={CHEVRON_UP} /> : <Icon d={CHEVRON_DOWN} />}
          </button>
        )}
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
          <>
            <div>
              <SmallUPlot
                payload={panel.payload}
                label="SLD profile"
                height={h}
                  xUnitOnTicks="Å"
                compact
                looks={panel.looks}
                bands={panel.bands}
                link={angle ? link : undefined}
                y2Title={panel.y2Title}
                y2Range={frozen?.y2 ?? panel.y2Range}
                xRange={frozen?.x}
                yRange={frozen?.y}
                yAxisLabel={panel.payload.yTitle}
                onFrame={onFrame}
                shades={shades}
                onPickX={first ? onPickX : undefined}
              />
            </div>
            {model && first && selectedLayerId && <SldHandles model={model} strip={first} layerId={selectedLayerId} sample={chosen} unit={unit} frame={frame} />}
            {readout && (
              <div className="qzk-wsh-readout" data-kind={readout.kind} data-testid="ws-drag-readout" title={readout.text} role={readout.kind === "hint" ? undefined : "status"}>
                {readout.text}
              </div>
            )}
          </>
        )}
      </PlotBox>
      {first && <SampleStrip strip={first} second={strips?.second ?? null} frame={frame} selectedId={selectedLayerId} onSelect={onSelectLayer} drag={model ? { model, sample: chosen, unit } : undefined} />}
      {angle && flatAngle === undefined && angleOpen && (
        <PlotBox testId="ws-angle-plot" kind="angle" share={0.5} fallback={100}>
          {(h) => <SmallUPlot payload={angle.payload} label="magnetisation angle" height={h} compact xUnitOnTicks="Å" yAxisLabel="°" yAxisSize={frame ? Math.round(frame.left) : undefined} rightPad={frame?.right} looks={angle.looks} bands={angle.bands} link={link} />}
        </PlotBox>
      )}
      {input.bandsNotDrawn && <div className="qzk-wsp-note">Uncertainty bands are not drawn on the nuclear and magnetic profiles.</div>}
      {input.sldBands.length > 0 && <div className="qzk-wsp-note">Shaded: 68% and 95% ranges.</div>}
    </div>
  );
}
