// FFT film-thickness section — view. Pick a channel, set wavelength / range /
// window, run the FFT, show thickness ± uncertainty, and push the FFT
// magnitude spectrum to the library. Thin — logic lives in useFftThickness.

import { DataTable } from "../../primitives/DataTable";
import { NumberField } from "../../primitives/NumberField";
import { Button, Select } from "../../primitives";
import { fmtNum as fmt } from "../../../lib/format";
import { lazyRegion } from "../../../lib/lazyRegion";
import ToolInputSummary from "../analysisselection/ToolInputSummary";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { FFT_THICKNESS_WINDOWS } from "./fftThicknessOptions";
import { FftThicknessBatch } from "./ReductionBatchSections";
import { useFftThickness } from "./useFftThickness";
import { FFT_X_AXES, type FftXAxis, rangeLabel } from "./xAxisKind";

const FftThicknessPresetBar = lazyRegion(() => import("./FftThicknessPresetBar"), "Presets");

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
    windowFn,
    setWindowFn,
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
      <Select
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
        <Select
          options={[{ value: "", label: xAxis && !xAxisChoice ? `${FFT_X_AXES.find((a) => a.value === xAxis)?.label} (from the file)` : "Not recognised: pick" }, ...FFT_X_AXES]}
          value={xAxisChoice ?? ""}
          onChange={(e) => setXAxisChoice(e.target.value === "" ? null : (e.target.value as FftXAxis))}
        />
        {(xAxis ?? "two_theta_deg") === "two_theta_deg" && (
          <>
            <label className="qzk-field-lbl" style={{ margin: 0 }}>
              Wavelength (Å)
            </label>
            <NumberField value={wavelength} width={88} step={0.0001} onChange={(v) => setWavelength(Number(v) || 0)} />
          </>
        )}
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          {rangeLabel(xAxis ?? "two_theta_deg", "min")}
        </label>
        <NumberField
          value={twoThetaMin ?? ""}
          width={88}
          placeholder="auto"
          onChange={(v) => setTwoThetaMin(v.trim() === "" ? null : Number(v))}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          {rangeLabel(xAxis ?? "two_theta_deg", "max")}
        </label>
        <NumberField
          value={twoThetaMax ?? ""}
          width={88}
          placeholder="auto"
          onChange={(v) => setTwoThetaMax(v.trim() === "" ? null : Number(v))}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Window
        </label>
        <Select options={[...FFT_THICKNESS_WINDOWS]} value={windowFn} onChange={(e) => setWindowFn(e.target.value)} />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Max thickness (nm)
        </label>
        <NumberField value={maxThicknessNm} width={88} onChange={(v) => setMaxThicknessNm(Number(v) || 0)} />
      </div>

      <Button variant="primary" size="sm" style={{ marginTop: 12 }} disabled={busy} onClick={() => void compute()}>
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
        <div style={{ marginTop: 12 }}>
          {stale && <OutOfDateNote block>the settings or rows changed after this result. Compute again.</OutOfDateNote>}
          <DataTable
            columns={["result", "value"]}
            rows={[
              ["Thickness", `${fmt(result.thickness_nm)} nm`],
              [
                "Uncertainty",
                result.uncertainty_nm == null ? `none: ${result.uncertainty_note || "the FFT peak width could not be bracketed"}` : `± ${fmt(result.uncertainty_nm)} nm`,
              ],
              ...(result.min_resolvable_nm == null || result.max_resolvable_nm == null
                ? []
                : [["Resolvable range", `${fmt(result.min_resolvable_nm)} to ${fmt(result.max_resolvable_nm)} nm (2π/Q range to π/dQ)`]]),
              ...(result.flanks ?? []).map((f) => [
                `Fringes ${f.side === "all" ? "(whole range)" : `${f.side} flank`}`,
                f.thickness_nm == null
                  ? `none: ${f.why || "no clear period"}`
                  : `${fmt(f.thickness_nm)} nm${f.error_nm == null ? "" : ` ± ${fmt(f.error_nm)}`}, ${fmt(f.periods)} periods, evidence ${fmt(f.f_stat)}${f.ok ? "" : ` (not used: ${f.why})`}`,
              ]),
              ["Points used", String(result.n_points)],
            ]}
          />
          <Button size="sm" style={{ marginTop: 8 }} onClick={toLibrary} disabled={!!addDisabledReason} title={addDisabledReason ?? undefined}>
            → Library
          </Button>
        </div>
      )}
      <FftThicknessBatch active={active} col={col} settings={t.batchSettings} />
    </div>
  );
}
