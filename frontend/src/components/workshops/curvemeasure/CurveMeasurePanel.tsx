// Crossings and rise time — view. Intersection of two curves, level crossings and
// rise / fall time, measured on the raw data as drawn (straight lines between
// samples). Logic lives in useCurveMeasure; the controls and the readout are
// their own components.

import ToolWindow from "../../overlays/ToolWindow";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { useReopenScope } from "../resultcommit/useReopenSession";
import { Button } from "../../primitives";
import { useAnalysisExtras } from "../../../store/analysisExtras";
import AnalysisInputSummary from "../analysisselection/AnalysisInputSummary";
import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import { columnName, plotXMismatch } from "../analysisselection/plotXGuard";
import { useApp } from "../../../store/useApp";
import CurveMeasureControls from "./CurveMeasureControls";
import CurveMeasureReadout from "./CurveMeasureReadout";
import { useCurveMeasure } from "./useCurveMeasure";

function CurveMeasurePanelBody() {
  const hide = useAnalysisExtras((s) => s.hide);
  const g = useCurveMeasure();
  const plotX = useApp((s) => s.xKey);
  const toolX = g.xCol < 0 ? null : g.xCol; // -1 is the X / time axis
  return (
    <ToolWindow id="curve-measure" title="Crossings and rise time" width={460} onClose={() => hide("curve-measure")}>
      <ReopenBanner tool="curve-measure" />
      {!g.hasData ? (
        <div className="qzk-helptext">Select a dataset with an X column and at least one Y column.</div>
      ) : (
        <>
          <AnalysisInputSummary inputs={g.inputs} />
          <AnalysisRangeSection toolId="curve-measure" active={g.active} noun="Measurement range" testId="curve-measure-range"
            xName={g.active ? columnName(g.active, toolX) : undefined}
            dragDisabled={g.active ? plotXMismatch(g.active, toolX, plotX) : undefined} />
          <CurveMeasureControls g={g} />
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <Button variant="primary" size="sm" disabled={g.busy} disabledReason={g.busy && "Still working; wait for it to finish."} onClick={() => void g.run()}>
              {g.busy ? "Measuring…" : "Measure"}
            </Button>
          </div>
          {g.error && (
            <div className="qzk-ds-meta" role="alert" style={{ marginTop: 10, color: "var(--warn)" }}>
              {g.error}
            </div>
          )}
          <CurveMeasureReadout g={g} />
          {g.result && (
            <div style={{ marginTop: 10 }}>
              <Button
                size="sm"
                disabled={!!g.addDisabledReason}
                title={g.addDisabledReason ?? "Add the measured positions as a new dataset"}
                onClick={g.add}
              >
                {g.replacing ? `Replace “${g.replacing}”` : "Add measurements as dataset"}
              </Button>
            </div>
          )}
        </>
      )}
    </ToolWindow>
  );
}

/** Remounts the body for each "Open in <tool>" session (it seeds once, at mount). */
export default function CurveMeasurePanel() {
  return <CurveMeasurePanelBody key={useReopenScope("curve-measure")} />;
}
