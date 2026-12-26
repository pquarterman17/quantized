// FFT film-thickness section — view. Pick a channel, set wavelength / range /
// range, fit the fringes, show thickness ± uncertainty with what each stretch
// of the scan found, and push the fringe spectrum to the library. Thin — logic lives in useFftThickness.

import { DataTable } from "../../primitives/DataTable";
import { NumberField } from "../../primitives/NumberField";
import { Button, Select } from "../../primitives";
import { plain, valueWithError } from "../../../lib/fitTableLayer";
import { lazyRegion } from "../../../lib/lazyRegion";
import ToolInputSummary from "../analysisselection/ToolInputSummary";
import AddToReportButton from "../windowreport/AddToReportButton";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { FftThicknessBatch } from "./ReductionBatchSections";
import { useFftThickness } from "./useFftThickness";
import { FFT_X_AXES, type FftXAxis, rangeLabel } from "./xAxisKind";
import { useRevealAfterRun } from "../resultbook/useRevealAfterRun";
import Icon from "../../../lib/Icon";
import { ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

const FftThicknessPresetBar = lazyRegion(() => import("./FftThicknessPresetBar"), "Presets");

const SIDE_WORDS = { low: "below the peaks", high: "above the peaks", between: "between the peaks", all: "in the whole range" } as const;

export default function FftThicknessSection() {
  const t = useFftThickness();
  const {
    active,
    columns,
    col,
    setCol,
    wavelength,
    setWavelength,
    xAxis,
    xAxisChoice,
    setXAxisChoice,
    axisProblem,
    twoThetaMin,
    twoThetaMax,
    setTwoThetaMin,
    setTwoThetaMax,
    maxThicknessNm,
    setMaxThicknessNm,
    result,
    stale,
    busy,
    error,
    compute,
    toLibrary,
    addDisabledReason,
  } = t;
  const reveal = useRevealAfterRun(result, busy);

  if (!active) {
    return (
      <div className="qzk-helptext" style={{ marginTop: 10, color: "var(--text-faint)" }}>
        Select an XRD dataset (2θ vs intensity) first.
      </div>
    );
  }

  return (
    <div style={{ marginTop: 10 }}>
      <ReopenBanner tool="fft-thickness" />
      <FftThicknessPresetBar t={t} />
      <label className="qzk-field-lbl">Intensity channel</label>
      <Select aria-label="Intensity channel"
        options={columns.map((c) => ({ value: String(c.index), label: c.label }))}
        value={String(col)}
        onChange={(e) => setCol(Number(e.target.value))}
      />
      {/* The rows the FFT reads: the analysis view (excluded and filtered-out rows are left out), said as every other tool says it. */}
      <div style={{ marginTop: 8 }}><ToolInputSummary xKey={null} columns={[col]} ignoreRowRange /></div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto auto",
          gap: "6px 12px",
          marginTop: 10,
          alignItems: "center",
        }}
      >
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          X axis
        </label>
        <Select aria-label="X axis"
          options={[{ value: "", label: xAxis && !xAxisChoice ? `${FFT_X_AXES.find((a) => a.value === xAxis)?.label} (from the file)` : "Not recognised: pick" }, ...FFT_X_AXES]}
          value={xAxisChoice ?? ""}
          onChange={(e) => setXAxisChoice(e.target.value === "" ? null : (e.target.value as FftXAxis))}
        />
        {(xAxis ?? "two_theta_deg") === "two_theta_deg" && (
          <>
            <label className="qzk-field-lbl" style={{ margin: 0 }}>
              Wavelength (Å)
            </label>
            <NumberField aria-label="Wavelength (Å)" value={wavelength} width={88} step={0.0001} onChange={(v) => setWavelength(Number(v) || 0)} />
          </>
        )}
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          {rangeLabel(xAxis ?? "two_theta_deg", "min")}
        </label>
        <NumberField aria-label={rangeLabel(xAxis ?? "two_theta_deg", "min")}
          value={twoThetaMin ?? ""}
          width={88}
          placeholder="auto"
          onChange={(v) => setTwoThetaMin(v.trim() === "" ? null : Number(v))}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          {rangeLabel(xAxis ?? "two_theta_deg", "max")}
        </label>
        <NumberField aria-label={rangeLabel(xAxis ?? "two_theta_deg", "max")}
          value={twoThetaMax ?? ""}
          width={88}
          placeholder="auto"
          onChange={(v) => setTwoThetaMax(v.trim() === "" ? null : Number(v))}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Max thickness (nm)
        </label>
        <NumberField aria-label="Max thickness (nm)" value={maxThicknessNm} width={88} onChange={(v) => setMaxThicknessNm(Number(v) || 0)} />
      </div>

      <Button variant="primary" size="sm" style={{ marginTop: 12 }} disabled={busy} disabledReason={busy && "Still working; wait for it to finish."} onClick={() => { reveal.arm(); void compute(); }}>
        {busy ? "Computing…" : "Compute"}
      </Button>

      {axisProblem && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>
          {axisProblem}
        </div>
      )}
      {error && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>
          {error}
        </div>
      )}

      {result && (
        <div ref={reveal.ref} style={{ marginTop: 12 }}>
          {stale && <OutOfDateNote block>the settings or rows changed after this result. Compute again.</OutOfDateNote>}
          <DataTable
            columns={["result", "value"]}
            rows={[
              ["Thickness", `${valueWithError(result.thickness_nm, result.uncertainty_nm)} nm`],
              ...(result.uncertainty_note ? [["Note", result.uncertainty_note]] : []),
              ...(result.refraction?.note ? [["Refraction", result.refraction.note]] : []),
              ...(result.min_resolvable_nm == null || result.max_resolvable_nm == null
                ? []
                : [["Resolvable range", `${plain(result.min_resolvable_nm, 3)} to ${plain(result.max_resolvable_nm, 3)} nm (2π/Q range to π/dQ)`]]),
              ...(result.flanks ?? []).map((f) => [
                `Fringes ${SIDE_WORDS[f.side]}`,
                f.ok && f.thickness_nm != null
                  ? `${valueWithError(f.thickness_nm, f.error_nm)} nm from ${plain(f.periods, 2)} periods${f.witnessed ? `, ${f.minima} minima agree` : ""}`
                  : `not used: ${f.why || "no clear fringes"}`,
              ]),
              ["Points used", String(result.n_points)],
            ]}
          />
          <Button size="sm" style={{ marginTop: 8 }} onClick={toLibrary} disabled={!!addDisabledReason} title={addDisabledReason ?? undefined}>
            <span><Icon d={ARROW_RIGHT} label="To" /> Library</span>
          </Button>
          <AddToReportButton style={{ marginTop: 8, marginLeft: 6 }} disabled={!t.reportSource} build={() => t.reportSource?.() ?? null} />
        </div>
      )}
      <FftThicknessBatch active={active} col={col} settings={t.batchSettings} />
    </div>
  );
}
