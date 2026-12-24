// "Detector map to reflectivity" window. The map with the band over it on the
// left, the curve and the settings on the right; the verdict chip and the three
// save buttons stay in view. Logic is in useReflMap, reflMapModel and
// reflMapChecks.

import { useEffect, useMemo, useState } from "react";

import { isLowAngleMap } from "../../../lib/reflmap/isLowAngleMap";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import ToolWindow from "../../overlays/ToolWindow";
import { Button, Select } from "../../primitives";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { useReopenScope } from "../resultcommit/useReopenSession";
import ChecksPanel, { MARK, TONE } from "./ChecksPanel";
import CurvePlot from "./CurvePlot";
import { mapFrames, nearest } from "./mapFrames";
import MapView from "./MapView";
import { checkReport } from "./reflMapChecks";
import { dragEdge, footprintMissing, formProblem, geometry, PRODUCER, withSmallestError } from "./reflMapModel";
import SettingsPanel from "./SettingsPanel";
import StripPlot from "./StripPlot";
import { useReflMap } from "./useReflMap";
import { useReflMapSave, type SaveThen } from "./useReflMapSave";
import "./reflMap.css";

export default function ReflMapWindow() {
  const id = useApp((s) => s.reflMapFor);
  const nonce = useReopenScope(PRODUCER.id);
  // Keyed: another map (or a reopened result) starts from its own settings.
  return id ? <Body key={`${id}:${nonce}`} mapId={id} /> : null;
}

function Body({ mapId }: { mapId: string }) {
  const datasets = useApp((s) => s.datasets);
  const setFor = useApp((s) => s.setReflMapFor);
  const map = datasets.find((d) => d.id === mapId);
  const pending = !!map?.pending;
  const resolve = useApp((s) => s.resolveDataset);
  useEffect(() => {
    if (pending) void resolve(mapId);
  }, [pending, mapId, resolve]);
  const others = useMemo(() => datasets.filter(isLowAngleMap), [datasets]);
  return (
    <ToolWindow id="reflmap" title="Detector map to reflectivity" width={1040} y={44} onClose={() => setFor(null)} helpTopic="Detector map to reflectivity">
      {!map ? <div role="alert" className="qzk-rm-warn">The map is no longer in the Library.</div>
        : pending ? <div role="status">Loading the map…</div>
        : <Extract key={map.id} map={map} others={others} onMap={setFor} />}
    </ToolWindow>
  );
}

function Extract({ map, others, onMap }: { map: Dataset; others: Dataset[]; onMap: (id: string) => void }) {
  const saveCurve = useReflMapSave();
  const m = useReflMap(map.id, map.data);
  const frames = useMemo(() => mapFrames(map.data), [map.data]);
  const [picked, setPicked] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [whole, setWhole] = useState(false);
  const details = m.result?.details ?? null;
  const geo = details ? geometry(m.form, details.band) : null;
  const centre = details?.ridge.offset_deg ?? 0;
  // The near view does not move under a dragged edge; it widens afterwards if an edge left it.
  const [near, setNear] = useState<readonly [number, number] | null>(null);
  const edge = geo ? geo.half + geo.gap + geo.win : 0;
  if (geo && (!near || (m.fresh && centre + edge > near[1] + 1e-9))) {
    const reach = Math.max(1.6 * edge, 0.2);
    setNear([centre - reach, centre + reach]);
  }
  const xRange = useMemo<readonly [number, number]>(() => (whole || !near ? [frames.lo, frames.hi] : near), [whole, near, frames]);
  const centres = useMemo(() => details?.angles.map((a) => ({ omega: a.omega, centre: a.centre })) ?? [], [details]);
  const report = useMemo(
    () => (m.checked ? checkReport(m.checked, { deadTime: Number(m.form.deadTime) > 0, footprint: m.form.footprint && !footprintMissing(m.form), intensityTag: String(map.data.metadata["intensity_tag"] ?? "") }) : null),
    [m.checked, m.form, map.data],
  );
  const raw = m.result?.curve;
  const curve = useMemo(() => (raw ? withSmallestError(raw, m.form.minError) : null), [raw, m.form.minError]);
  const angle = picked !== null && details ? details.angles[nearest(details.angles.map((a) => a.omega), picked)] : null;
  const frame = angle ? frames.frames[nearest(frames.frames.map((f) => f.omega), angle.omega)] : null;
  const problem = formProblem(m.form);
  const ready = m.fresh && !!report && !problem;
  const save = (then: SaveThen): void => {
    if (ready && m.result && report) saveCurve(map, m.result, m.form, report, then);
  };
  const tone = report ? TONE[report.verdict] : "ok";
  return (
    <div className="qzk-rm">
      <ReopenBanner tool={PRODUCER.id} />
      <div className="qzk-rm-bar">
        {others.length > 1
          ? <Select aria-label="Map" options={others.map((d) => ({ value: d.id, label: d.name }))} value={map.id} onChange={(e) => onMap(e.target.value)} />
          : <span className="qzk-rm-name" title={map.name}>{map.name}</span>}
        {report && (
          <button type="button" className={`qzk-rm-verdict qzk-rm-${tone}`} aria-expanded={open} title="Show what was checked." onClick={() => setOpen(!open)} data-testid="refl-map-verdict">
            <span aria-hidden="true">{MARK[tone]}</span> {report.headline}
          </button>
        )}
        {m.updating && <span className="qzk-rm-faint" role="status">Updating…</span>}
        <span className="qzk-rm-actions">
          <Button disabled={!ready} onClick={() => save("stay")} title="Add the curve to the Library with its settings.">Save curve</Button>
          <Button disabled={!ready} onClick={() => save("reflectometry")} title="Save the curve and fit it.">Save and open in Reflectometry</Button>
          <Button disabled={!ready} onClick={() => save("combine")} title="Save the curve and join it with other scans.">Save and open in Combine scans</Button>
        </span>
      </div>
      {open && report && <ChecksPanel report={report} />}
      {(problem ?? m.error) && <div role="alert" className="qzk-rm-warn">{problem ?? m.error}</div>}
      <div className="qzk-rm-cols">
        <div className="qzk-rm-left">
          <div className="qzk-rm-maphead">
            <SegmentedControl aria-label="Map range" options={[{ value: "near", label: "Near the beam" }, { value: "whole", label: "Whole map" }]} value={whole ? "whole" : "near"} onChange={(v) => setWhole(v === "whole")} />
            {geo && <span className="qzk-rm-faint" data-testid="refl-map-numbers">Band ±{geo.half.toFixed(3)}°, gap {geo.gap.toFixed(3)}°, window {geo.win.toFixed(3)}°</span>}
          </div>
          <MapView map={frames} xRange={xRange} centres={centres} geo={geo} picked={angle?.omega ?? null} onPick={setPicked}
            onDrag={(edge, d) => geo && details && m.patch(dragEdge(edge, d, geo, details.band.channel_deg))} onDragging={m.setDragging} />
          {angle && frame && geo
            ? <StripPlot frame={frame} angle={angle} geo={geo} view={xRange} onClose={() => setPicked(null)} />
            : <div className="qzk-rm-faint">Click an angle to see its strip.</div>}
        </div>
        <div className="qzk-rm-right">
          <div className="qzk-rm-curve" style={{ opacity: m.fresh ? 1 : 0.55 }} aria-busy={!m.fresh}>
            {curve ? <CurvePlot curve={curve} height={300} /> : <div className="qzk-rm-empty">{m.error ? "No curve." : "Working…"}</div>}
          </div>
          <SettingsPanel form={m.form} patch={m.patch} geo={geo} ridge={details?.ridge ?? null} />
        </div>
      </div>
    </div>
  );
}
