// Peak analyzer wizard (#31) — the five step bodies. Presentational: every
// piece of state lives in usePeakWizard (passed down as `w`), so Back/Next
// never loses edits and each component stays small. The panel keys these by
// the recipe revision, so applying a saved recipe re-seeds the local fields.

import { useState } from "react";

import { fmtNum } from "../../../lib/format";
import { fmtValueErr } from "../../../lib/fitValueFormat";
import { peakFitStatus } from "../../../lib/peakFitStatus";
import { INTEGRATE_BASELINES, PEAK_LINK_MODES, PEAK_SHAPES, peakClamp, type IntegrateBaseline } from "../../../lib/peakwizard";
import { Checkbox } from "../../primitives/Checkbox";
import { DataTable } from "../../primitives/DataTable";
import { NumberField } from "../../primitives/NumberField";
import { Button, Select, StatusDot } from "../../primitives";
import { OutOfDateNote, WorkbenchMessage } from "../workbench/WorkbenchParts";
import ModelFitStep from "./ModelFitStep";
import ModelSetupView, { EngineSelect } from "./ModelSetupView";
import { planFind } from "../peaks/peakXrd";
import { findSourceOf } from "./findSource";
import { prominenceFloor } from "./peakDefaults";
import StepFindAdvanced from "./StepFindAdvanced";
import { clamped, faint, Num } from "./stepFields";
import type { PeakWizardState } from "./usePeakWizard";

export { StepRangeBaseline } from "./StepRangeBaseline";

/** ② Find peaks: auto-find knobs + editable candidate list + manual add, plus
 *  click-on-plot editing (interaction item 5) while this step is showing. */
export function StepFindPeaks({ w }: { w: PeakWizardState }) {
  const [manualX, setManualX] = useState<number | null>(null);
  const src = findSourceOf(w.active);
  const xrd = !!src && planFind(src.metadata ?? {}, {}, src.prefs).path === "/api/peaks/find-xrd"; // the scan Find peaks sends to the XRD search
  return (
    <>
      {w.markerEditActive && (
        <div className="qzk-ds-meta" style={{ ...faint, marginBottom: 6 }}>
          Click the graph to add a peak (it snaps to a nearby apex) · click a marker to remove it (Esc to pause)
        </div>
      )}
      <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
        <Num
          label="SNR ≥"
          value={w.recipe.find.snr_threshold}
          onValue={clamped(peakClamp.snrThreshold, (snr_threshold) => w.patchRecipe({ find: { snr_threshold } }))}
        />
        <Num
          label="max peaks"
          value={w.recipe.find.max_peaks}
          onValue={clamped(peakClamp.maxPeaks, (max_peaks) => w.patchRecipe({ find: { max_peaks } }))}
        />
        <Button size="sm" variant="primary" disabled={w.findBusy} disabledReason={w.findBusy && "Still working; wait for it to finish."} onClick={() => void w.runFind()}>
          {w.findBusy ? "Finding…" : "Find peaks"}
        </Button>
      </div>
      {w.recipe.find.strict_prominence && (
        // The adaptive find (UX8-D, lib/peakwizard DEFAULT_RECIPE), said plainly:
        // the floor the route applies, after the sensitivity (./peakDefaults).
        <div className="qzk-ds-meta" style={{ ...faint, marginTop: 4 }} data-testid="peak-find-floor">
          {xrd
            ? "Powder XRD search, as Find peaks: peaks are judged against the measured count noise, and Kα2 copies, humps and satellites are screened out."
            : `Besides the SNR limit, a peak's prominence must reach 4× the noise and ${+(prominenceFloor(w.recipe.find) * 100).toPrecision(3)} % of the tallest peak (Advanced ▸ Min prominence, Sensitivity).`}
        </div>
      )}
      <WorkbenchMessage refusal={w.findRefused ? w.findError : null} error={w.findRefused ? null : w.findError} />
      {w.findStale && !w.findBusy && (
        <div className="qzk-ds-meta" style={{ marginTop: 6, color: "var(--warn)" }}>
          <OutOfDateNote block>the peaks below were found with other settings or another trace. Press Find peaks to find them again (your edits to the list are replaced).</OutOfDateNote>
        </div>
      )}
      <StepFindAdvanced w={w} />
      {w.candidates.length > 0 && (
        <div style={{ marginTop: 8, maxHeight: "var(--qz-peak-table-h, 180px)", overflowY: "auto" }}>
          <table className="qz-table">
            <thead>
              <tr>
                <th></th>
                <th>center</th>
                <th>height</th>
                <th>FWHM</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {w.candidates.map((c, i) => (
                <tr key={i} style={c.included ? undefined : { opacity: 0.45 }}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`include peak ${i + 1}`}
                      checked={c.included}
                      onChange={() => w.togglePeak(i)}
                    />
                  </td>
                  <td>{fmtNum(c.center)}</td>
                  <td>{fmtNum(c.height)}</td>
                  <td>{fmtNum(c.fwhm)}</td>
                  <td>
                    <Button
                      aria-label="Remove peak" variant="ghost" size="sm"
                      title={c.manual ? "remove manual peak" : "remove"}
                      onClick={() => w.removePeak(i)}
                    >
                      ×
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ display: "flex", gap: 6, alignItems: "flex-end", marginTop: 8 }}>
        <Num label="add peak at x =" value={manualX} onValue={setManualX} />
        <Button
          size="sm"
          disabled={manualX === null}
          onClick={() => {
            if (manualX !== null) w.addPeakAt(manualX);
            setManualX(null);
          }}
        >
          + Add
        </Button>
      </div>
    </>
  );
}

/** ③ Model & constraints. */
export function StepModel({ w }: { w: PeakWizardState }) {
  const m = w.recipe.model;
  if (w.model.engine === "model") return <ModelSetupView w={w} />;
  return (
    <>
      <EngineSelect w={w} />
      <label className="qzk-field-lbl" style={{ marginTop: 6 }}>Peak shape</label>
      <Select aria-label="Peak shape"
        options={PEAK_SHAPES.map((s) => ({ value: s, label: s }))}
        value={m.shape}
        onChange={(e) => w.patchRecipe({ model: { shape: e.target.value } })}
      />
      <label className="qzk-field-lbl" style={{ marginTop: 6 }}>
        Width linking
      </label>
      <Select aria-label="Width linking"
        options={PEAK_LINK_MODES.map((s) => ({ value: s, label: s }))}
        value={m.linkMode}
        onChange={(e) => w.patchRecipe({ model: { linkMode: e.target.value } })}
      />
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", marginTop: 6 }}>
        <Num
          label="background degree"
          value={m.bgDegree}
          onValue={clamped(peakClamp.bgDegree, (bgDegree) => w.patchRecipe({ model: { bgDegree } }))}
        />
        <Checkbox checked={m.constrain} onChange={(v) => w.patchRecipe({ model: { constrain: v } })}>
          constrain to window
        </Checkbox>
      </div>
      <div className="qzk-ds-meta" style={{ ...faint, marginTop: 8 }}>
        {w.candidates.filter((c) => c.included).length} peak(s) will be fit simultaneously with
        a shared polynomial background.
      </div>
    </>
  );
}

/** A value with its PDG-rounded 1σ when the fit reported one, else bare. */
const fmtValueErrOr = (v: number, e: number | null | undefined): string =>
  typeof e === "number" && Number.isFinite(e) && e > 0 ? fmtValueErr(v, e) : fmtNum(v);

/** ④ Fit & review: run the simultaneous fit, per-peak table + GOF. */
export function StepFitReview({ w }: { w: PeakWizardState }) {
  const r = w.fitResult;
  const status = r ? peakFitStatus(r) : null;
  if (w.model.engine === "model") return <ModelFitStep w={w} />;
  return (
    <>
      <Button size="sm" variant="primary" disabled={w.fitBusy} disabledReason={w.fitBusy && "Still working; wait for it to finish."} onClick={() => void w.runFit()}>
        {w.fitBusy ? "Fitting…" : r ? "Re-fit" : "Fit"}
      </Button>
      {w.fitError && (
        <div className="qzk-ds-meta" style={{ color: "var(--danger)", marginTop: 6 }}>
          {w.fitError}
        </div>
      )}
      {r && (
        <div style={{ marginTop: 8 }}>
          <StatusDot
            // lib/peakFitStatus: warn on non-convergence, R² < 0.98 or RMSE > 3× noise.
            tone={r.R2 == null ? "warn" : status?.tone}
            label={<span>{r.model} · R² = {fmtNum(r.R2)} · RMSE = {fmtNum(r.rmse)}{status?.tone === "warn" && ` · ${status.text.split(" · ")[0]}`}</span>}
          />
          <div style={{ marginTop: 6, maxHeight: "var(--qz-peak-table-h, 200px)", overflowY: "auto" }}>
            <DataTable
              columns={["#", "center", "FWHM", "height", "area"]}
              rows={r.peaks.map((p, i) => [
                i + 1,
                fmtValueErrOr(p.center, p.centerErr),
                fmtValueErrOr(p.fwhm, p.fwhmErr),
                fmtValueErrOr(p.height, p.heightErr),
                fmtValueErrOr(p.area, p.areaErr),
              ])}
            />
          </div>
        </div>
      )}
    </>
  );
}

const INTEGRATE_BASELINE_LABELS: { value: IntegrateBaseline; label: string }[] = INTEGRATE_BASELINES.map((value) => ({
  value,
  label: value === "linear" ? "Straight line between the region ends"
    : value === "tangent" ? "Tangent (both flanks)" : "None (area above zero)",
}));

/** ⑤ Report: fit report, or the #32 integrate-only path, + recipe save. */
export function StepReport({ w }: { w: PeakWizardState }) {
  const [name, setName] = useState("");
  const mode = w.recipe.report.mode;
  return (
    <>
      <label className="qzk-field-lbl">Output</label>
      <Select
        aria-label="report output"
        options={[
          { value: "fit", label: "Fit report (peak table + GOF)" },
          { value: "integrate", label: "Integrate-only (areas / centroids / %)" },
        ]}
        value={mode}
        onChange={(e) => w.patchRecipe({ report: { mode: e.target.value as "fit" | "integrate" } })}
      />
      {mode === "integrate" && (
        <div style={{ display: "flex", gap: 6, alignItems: "flex-end", marginTop: 6 }}>
          <Num
            label="region width (×FWHM)"
            value={w.recipe.report.regionWidth}
            onValue={clamped(peakClamp.regionWidth, (regionWidth) => w.patchRecipe({ report: { regionWidth } }))}
          />
          <Button size="sm" disabled={w.fitBusy} onClick={() => void w.runIntegrate()}>
            Integrate
          </Button>
        </div>
      )}
      {mode === "integrate" && (
        <div style={{ marginTop: 6 }}>
          <label className="qzk-field-lbl">Baseline in each region</label>
          <Select
            aria-label="integration baseline"
            options={INTEGRATE_BASELINE_LABELS}
            value={w.recipe.report.integrateBaseline ?? "linear"}
            onChange={(e) => w.patchRecipe({ report: { integrateBaseline: e.target.value as IntegrateBaseline } })}
          />
        </div>
      )}
      {w.fitError && (
        <div className="qzk-ds-meta" style={{ color: "var(--danger)", marginTop: 6 }}>
          {w.fitError}
        </div>
      )}
      {mode === "integrate" && w.integrateResult && (
        <div style={{ marginTop: 8, maxHeight: "var(--qz-peak-table-h, 180px)", overflowY: "auto" }}>
          <DataTable
            columns={["region", "area", "%", "centroid", "FWHM"]}
            rows={w.integrateResult.peaks.map((p) => [
              `${fmtNum(p.region[0])}–${fmtNum(p.region[1])}`,
              fmtNum(p.area),
              fmtNum(p.area_pct),
              fmtNum(p.centroid),
              fmtNum(p.fwhm),
            ])}
          />
        </div>
      )}
      {w.reportBlock && (
        <div className="qzk-ds-meta qzk-msg" style={{ color: "var(--warn)", marginTop: 6 }}>
          {w.reportBlock}
        </div>
      )}
      <div style={{ marginTop: 10 }}>
        <Button
          size="sm"
          variant="primary"
          disabled={w.reportBusy || (mode === "fit" ? !w.canReportFit : !w.integrateResult)}
          onClick={() => void w.toReport()}
        >
          {w.reportBusy ? "Adding…" : "Add to report"}
        </Button>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "flex-end", marginTop: 12 }}>
        <span style={{ display: "inline-flex", flexDirection: "column", gap: 2, flex: 1 }}>
          <label className="qzk-field-lbl">Save as recipe</label>
          <NumberField aria-label="Save as recipe"
            numeric={false}
            width={160}
            value={name}
            placeholder="recipe name"
            onChange={setName}
          />
        </span>
        <Button size="sm" disabled={!name.trim()} onClick={() => w.saveRecipe(name.trim())}>
          Save
        </Button>
      </div>
    </>
  );
}
