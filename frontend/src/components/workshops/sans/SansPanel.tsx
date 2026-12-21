// Small-angle scattering — view. One window for the usual first steps on I(Q): a Guinier
// fit (radius of gyration, I(0)), a power-law / Porod fit with a flat background, and the
// derived plots (Kratky, Porod, Zimm). Pick Q, I and its error, set the Q range, Run.
// Form-factor models (sphere, shell, cylinder) are in Curve fit, category "SANS".
// Logic lives in useSans.

import ToolWindow from "../../overlays/ToolWindow";
import { Button, Select } from "../../primitives";
import { useAnalysisExtras } from "../../../store/analysisExtras";
import { useApp } from "../../../store/useApp";
import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import { columnName, plotXMismatch } from "../analysisselection/plotXGuard";
import { pickOptions } from "../analysisextras/columnPicks";
import { Q_UNIT_OPTIONS, type QUnit } from "./sansInput";
import SansBatch from "./SansBatch";
import SansResults from "./SansResults";
import SansSettings from "./SansSettings";
import { useReopenScope } from "../resultcommit/useReopenSession";
import { useSans, type SansMode } from "./useSans";

const MODES: { value: SansMode; label: string }[] = [
  { value: "guinier", label: "Guinier (radius of gyration)" },
  { value: "power", label: "Power law / Porod" },
  { value: "model", label: "Model fit (sphere, shell, cylinder)" },
  { value: "derived", label: "Kratky, Zimm, I·Q⁴ plots" },
];

function SansPanelBody() {
  const hide = useAnalysisExtras((s) => s.hide);
  const s = useSans();
  const plotX = useApp((a) => a.xKey);
  const opts = pickOptions(s.columns);
  const optional = [{ value: "none", label: "none" }, ...opts];
  const pickOpt = (v: string): number | null => (v === "none" ? null : Number(v));

  return (
    <ToolWindow id="sans" title="Small-angle scattering" width={500} dockable onClose={() => hide("sans")}>
      {!s.active || s.columns.length < 2 ? (
        <div className="qzk-helptext">Select a worksheet with Q and intensity columns (intensity against Q).</div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div>
              <label className="qzk-field-lbl">Q column</label>
              <Select aria-label="Q column" options={opts} value={String(s.picks.q)} onChange={(e) => s.setPicks((p) => ({ ...p, q: Number(e.target.value) }))} />
            </div>
            <div>
              <label className="qzk-field-lbl">Q unit</label>
              <Select aria-label="Q unit" options={Q_UNIT_OPTIONS} value={s.qUnit} onChange={(e) => s.setQUnit(e.target.value as QUnit)} />
            </div>
            <div>
              <label className="qzk-field-lbl">Intensity I</label>
              <Select aria-label="Intensity column" options={opts} value={String(s.picks.i)} onChange={(e) => s.setPicks((p) => ({ ...p, i: Number(e.target.value) }))} />
            </div>
            <div>
              <label className="qzk-field-lbl">Error of I</label>
              <Select aria-label="Error column" options={optional} value={s.picks.di === null ? "none" : String(s.picks.di)} onChange={(e) => s.setPicks((p) => ({ ...p, di: pickOpt(e.target.value) }))} />
            </div>
            <div>
              <label className="qzk-field-lbl">Slit width (dQl)</label>
              <Select aria-label="Slit width column" options={optional} value={s.picks.dql === null ? "none" : String(s.picks.dql)} onChange={(e) => s.setPicks((p) => ({ ...p, dql: pickOpt(e.target.value) }))} />
            </div>
            <div>
              <label className="qzk-field-lbl">Resolution (dQ)</label>
              <Select aria-label="Resolution column" options={optional} value={s.picks.dq === null ? "none" : String(s.picks.dq)} onChange={(e) => s.setPicks((p) => ({ ...p, dq: pickOpt(e.target.value) }))} />
            </div>
            <div>
              <label className="qzk-field-lbl">Analysis</label>
              <Select aria-label="Analysis" options={MODES} value={s.mode} onChange={(e) => s.setMode(e.target.value as SansMode)} />
            </div>
          </div>
          {s.qUnitAssumed && (
            <div className="qzk-helptext" role="status" style={{ marginTop: 6 }}>
              The Q column gives no unit, so Q is assumed to be in {s.qUnit === "1/A" ? "1/Å" : "1/nm"}. Check it: the radius comes out in its inverse.
            </div>
          )}
          {s.iUnit === "" && (
            <div className="qzk-helptext" style={{ marginTop: 6 }}>The intensity column gives no unit, so none is stated in the results.</div>
          )}
          {s.picks.di === null && (
            <div className="qzk-helptext" style={{ marginTop: 6 }}>
              Without an error column every point counts alike on the log scale, and the errors below come from the scatter of the points.
            </div>
          )}
          <SansSettings s={s} />
          <AnalysisRangeSection toolId="sans" active={s.active} noun="Q range" xOnly testId="sans-range"
            xName={columnName(s.active, s.picks.q)} dragDisabled={plotXMismatch(s.active, s.picks.q, plotX)} />
          <Button variant="primary" size="sm" style={{ marginTop: 10 }} disabled={s.busy} onClick={() => void s.compute()}>
            {s.busy ? "Working…" : "Run"}
          </Button>
          {s.error && (
            <div className="qzk-ds-meta" role="alert" style={{ marginTop: 10, color: "var(--warn)" }}>
              {s.error}
            </div>
          )}
          {s.stale && !s.error && (
            <div className="qzk-ds-meta" role="status" style={{ marginTop: 10 }}>
              The settings or the data changed after the last result. Run again.
            </div>
          )}
          <SansResults s={s} />
          <SansBatch s={s} />
        </>
      )}
    </ToolWindow>
  );
}

/** Remounts the body for each "Open in Small-angle scattering" session (it seeds once, at mount). */
export default function SansPanel() {
  return <SansPanelBody key={useReopenScope("sans")} />;
}
