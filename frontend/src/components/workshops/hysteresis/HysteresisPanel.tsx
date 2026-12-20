// Hysteresis workshop — view. A draggable ToolWindow that shows the extracted
// loop parameters (Hc / Mr / Ms / squareness / loop area / SFD) for the active
// M-H dataset. Thin by design — all logic lives in useHysteresis.

import ToolWindow from "../../overlays/ToolWindow";
import { DataTable } from "../../primitives/DataTable";
import { Button } from "../../primitives";
import ResultWarnings from "../../primitives/ResultWarnings";
import { fmtNum } from "../../../lib/format";
import { clearSelectionForTool } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { columnName, plotXMismatch } from "../analysisselection/plotXGuard";
import { ownXKey } from "../../../lib/perSeriesX";
import { plottedYKey } from "../../../lib/fitselectionActions";
import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import AnalysisInputReview from "../analysisselection/AnalysisInputReview";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { useReopenScope } from "../resultcommit/useReopenSession";
import HysteresisBatchSection from "./HysteresisBatchSection";
import HysteresisByLevel from "./HysteresisByLevel";
import HysteresisLoops from "./HysteresisLoops";
import { useHysteresis } from "./useHysteresis";

export default function HysteresisPanel() {
  const setOpen = useApp((s) => s.setHysteresisOpen);
  const plotX = useApp((s) => s.xKey);
  const plotYs = useApp((s) => s.yKeys);
  const order = useApp((s) => s.seriesOrder);
  useReopenScope("hysteresis-background");
  const { active, result, units, busy, warning, error, bgBusy, subtractBackground, loops, loopBackground, setLoopBackground, openTails } =
    useHysteresis();
  const { h, m } = units;
  // The loop's field is the plotted Y's OWN X (a per-series X), which a drag on the plot may not be.
  const yKey = active ? plottedYKey(active, plotX, plotYs, order) : null;
  const fieldKey = active && yKey !== null ? { own: ownXKey(active, plotX, yKey) } : null;
  const area = h && m ? `${h}·${m}` : "";

  const sfd = (result?.SFD as Record<string, unknown> | undefined) ?? {};
  const warnings = (result?.warnings as string[] | undefined) ?? [];
  const hc = Array.isArray(result?.Hc) ? (result.Hc as unknown[]).filter((v): v is number => typeof v === "number" && Number.isFinite(v)) : [];
  const hcFinite = typeof result?.HcMean === "number" && Number.isFinite(result.HcMean);
  const rows: (string | number)[][] = result
    ? [
        // Hc is half the distance between the two M = 0 crossings; the shift is their midpoint (exchange bias).
        ["Hc", fmtNum(result.HcMean), h],
        ...(typeof result.HcUncertainty === "number" && result.HcUncertainty > 0 ? [["Hc known to about", fmtNum(result.HcUncertainty), h]] : []),
        // One crossing only: show it, and the notes say Hc cannot be told from a shift.
        ...(!hcFinite && hc.length === 1 ? [["Only M = 0 crossing", fmtNum(hc[0]), h]] : []),
        ["Loop shift", fmtNum(result.HShift), h],
        ["Mr", fmtNum(result.MrMean), m],
        ["Vertical shift", fmtNum(result.MShift), m],
        ["Ms", fmtNum(result.MsMean), m],
        ["Squareness", fmtNum(result.squareness), ""],
        ["Loop area", fmtNum(result.loopArea), area],
        ["SFD peak H", fmtNum(sfd.peakH), h],
        ["SFD FWHM", fmtNum(sfd.fwhm), h],
      ]
    : [];

  return (
    <ToolWindow id="hysteresis" title="Hysteresis" width={560} dockable busy={busy} onClose={() => {
      clearSelectionForTool("hysteresis");
      setOpen(false);
    }}>
      <ReopenBanner tool="hysteresis-background" />
      <AnalysisInputReview toolId="hysteresis" singleY supportsBatch />
      <AnalysisRangeSection toolId="hysteresis" active={active} noun="Hysteresis range" testId="hysteresis-range"
        xName={fieldKey && active ? columnName(active, fieldKey.own) : undefined} dragDisabled={fieldKey && active ? plotXMismatch(active, fieldKey.own, plotX) : undefined} />
      {!active && (
        <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>
          Select an M-H dataset.
        </div>
      )}
      {active && busy && <div className="qzk-ds-meta">Analyzing…</div>}
      {active && error && (
        <div className="qzk-ds-meta" role="alert" style={{ color: "var(--danger)", fontFamily: "var(--font-sans)" }}>
          {error}
        </div>
      )}
      {active && warning && (
        <div className="qzk-ds-meta" style={{ color: "var(--warn, #c90)", fontFamily: "var(--font-sans)" }}>
          {warning}
        </div>
      )}
      {active && loops && (
        <HysteresisLoops active={active} loops={loops} background={loopBackground} onBackground={setLoopBackground} />
      )}
      {rows.length > 0 && (
        <>
          <ResultWarnings warnings={warnings} />
          {typeof result?.backgroundSlope === "number" && Number.isFinite(result.backgroundSlope) && (
            <div className="qzk-ds-meta" data-testid="hysteresis-background-offer">
              The slope at high field is a linear background, not saturation: Hc, Mr and Ms above are biased by it.{" "}
              <Button size="sm" disabled={bgBusy} onClick={() => void subtractBackground()}>
                Subtract it now (adds a bg-sub worksheet)
              </Button>
            </div>
          )}
          <DataTable columns={["parameter", "value", "unit"]} rows={rows} />
        </>
      )}
      {active && openTails && (
        <div className="qzk-ds-meta" role="alert" data-testid="hysteresis-open-tails" style={{ color: "var(--danger)", fontFamily: "var(--font-sans)" }}>
          Background not subtracted. {openTails}{" "}
          <Button size="sm" disabled={bgBusy} onClick={() => void subtractBackground(true)}>Subtract anyway</Button>
        </div>
      )}
      {active && (
        <div style={{ marginTop: 10 }}>
          <Button
            size="sm"
            disabled={bgBusy}
            onClick={() => void subtractBackground()}
            title="Subtract the high-field linear background over the full filtered worksheet and center the loop into a new (bg-sub) dataset."
          >
            {bgBusy ? "Subtracting…" : "Subtract linear background"}
          </Button>
        </div>
      )}
      <HysteresisBatchSection />
      <HysteresisByLevel />
    </ToolWindow>
  );
}
