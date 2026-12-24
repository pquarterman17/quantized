// Peak tracking — follow one peak through a series of scans (temperature, field,
// time) from a starting position. A draggable ToolWindow; state is
// ./usePeakTrack, the pure rules ./peakTrack.

import { useAnalysisExtras } from "../../../store/analysisExtras";
import ToolWindow from "../../overlays/ToolWindow";
import { Button, Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { useReopenScope } from "../resultcommit/useReopenSession";
import { WorkbenchMessage } from "../workbench/WorkbenchParts";
import PeakTrackResults from "./PeakTrackResults";
import { usePeakTrack } from "./usePeakTrack";

const row = { display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap", alignItems: "flex-end" } as const;
const field = { flex: "1 1 120px", minWidth: 0 } as const;

export default function PeakTrackPanel() {
  return <PeakTrackBody key={useReopenScope("peak-track")} />;
}

function PeakTrackBody() {
  const hide = useAnalysisExtras((s) => s.hide);
  const c = usePeakTrack();
  const xUnit = c.xUnit ? ` (${c.xUnit})` : "";
  const yUnit = c.yUnit ? ` (${c.yUnit})` : "";
  return (
    <ToolWindow id="peak-track" title="Peak tracking" width={480} onClose={() => hide("peak-track")}>
      <ReopenBanner tool="peak-track" />
      <form onSubmit={(e) => { e.preventDefault(); void c.start(); }}>
        <div className="qzk-ds-meta" style={{ marginTop: 0 }}>
          {c.channels
            ? <>Follows one peak of <b>{c.channels.yLabel}</b> vs <b>{c.xName}</b> from scan to scan.</>
            : "Plot the column to track on the active dataset."}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 8 }}>
          <span className="qzk-field-lbl" style={{ margin: 0, flex: 1 }}>Scans ({c.picked.length} picked)</span>
          <Button type="button" size="sm" onClick={() => c.setPicked(c.datasets.map((d) => d.id))}>All</Button>
          <Button type="button" size="sm" onClick={() => c.setPicked([])}>None</Button>
        </div>
        <div role="group" aria-label="scans to track" style={{ display: "flex", flexDirection: "column", gap: 2, maxHeight: 110, overflow: "auto", marginTop: 4 }}>
          {c.datasets.map((d) => (
            <Checkbox key={d.id} checked={c.picked.includes(d.id)} onChange={() => c.togglePicked(d.id)}>{d.name}</Checkbox>
          ))}
        </div>
        <div style={row}>
          <label style={field}>
            <span className="qzk-field-lbl">Series order</span>
            <Select aria-label="Series order" options={[{ value: "", label: "Library order" }, ...c.fields]} value={c.orderBy} onChange={(e) => c.setOrderBy(e.target.value)} />
          </label>
          <label style={field}>
            <span className="qzk-field-lbl">Start position{xUnit}</span>
            <NumberField aria-label="Start position" value={c.seedValue} width={100} onChange={c.setSeedText} />
          </label>
          <label style={field}>
            <span className="qzk-field-lbl">Search ± window{xUnit}</span>
            <NumberField aria-label="Search window" title="Half-width searched on each side; 0 is automatic (5 % of the X range)" value={c.windowValue} width={100} onChange={c.setWindowText} />
          </label>
        </div>
        <div style={row}>
          <label style={field}>
            <span className="qzk-field-lbl">Peak shape</span>
            <Select aria-label="Peak shape" options={[{ value: "gaussian", label: "Gaussian" }, { value: "lorentzian", label: "Lorentzian" }]} value={c.shape} onChange={(e) => c.setShape(e.target.value === "lorentzian" ? "lorentzian" : "gaussian")} />
          </label>
          <label style={field}>
            <span className="qzk-field-lbl">Baseline</span>
            <Select aria-label="Baseline" options={[{ value: "none", label: "None (from zero)" }, { value: "linear", label: "Linear (window ends)" }]} value={c.baseline} onChange={(e) => c.setBaseline(e.target.value === "linear" ? "linear" : "none")} />
          </label>
          <label style={field}>
            <span className="qzk-field-lbl">Minimum height{yUnit}</span>
            <NumberField aria-label="Minimum height" value={c.minHeight} width={100} onChange={c.setMinHeight} />
          </label>
        </div>
        <div style={{ marginTop: 8 }}>
          <Checkbox checked={c.follow} onChange={c.setFollow} title="Centre each search on the position found in the scan before">
            Follow the peak as it moves
          </Checkbox>
        </div>
        <Button type="submit" variant="primary" size="sm" disabled={c.busy || c.block !== null} disabledReason={c.busy ? "Still working; wait for it to finish." : c.block} style={{ marginTop: 8, width: "100%" }}>
          {c.busy ? "Tracking…" : "Track peak"}
        </Button>
      </form>
      {c.block && <div className="qzk-helptext" style={{ marginTop: 4 }}>{c.block}</div>}
      <WorkbenchMessage error={c.error} />
      <PeakTrackResults c={c} />
    </ToolWindow>
  );
}
