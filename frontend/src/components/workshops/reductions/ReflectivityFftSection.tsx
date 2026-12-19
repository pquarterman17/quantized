// Reflectivity FFT section — view. Kiessig-fringe thickness(es) + MATLAB's
// superlattice harmonic analysis. XRR (2θ) needs a wavelength; NR (Q) does
// not. "→ Library" pushes the FFT magnitude spectrum as a new dataset. Thin —
// logic lives in useReflectivityFft.

import { Checkbox } from "../../primitives/Checkbox";
import { DataTable } from "../../primitives/DataTable";
import { NumberField } from "../../primitives/NumberField";
import { Button, Select } from "../../primitives";
import { fmtNum as fmt } from "../../../lib/format";
import { lazyRegion } from "../../../lib/lazyRegion";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { ReflectivityFftBatch } from "./ReductionBatchSections";
import { REFLECTIVITY_FFT_PREPROCESS, REFLECTIVITY_FFT_WINDOWS } from "./reflectivityFftOptions";
import { type ReflFftPreprocess, useReflectivityFft } from "./useReflectivityFft";

const ReflectivityFftPresetBar = lazyRegion(() => import("./ReflectivityFftPresetBar"), "Presets");

export default function ReflectivityFftSection() {
  const t = useReflectivityFft();
  const {
    active,
    columns,
    col,
    setCol,
    isNeutron,
    setIsNeutron,
    wavelength,
    setWavelength,
    xMin,
    xMax,
    setXMin,
    setXMax,
    windowFn,
    setWindowFn,
    preprocess,
    setPreprocess,
    maxThicknessNm,
    setMaxThicknessNm,
    peakProminence,
    setPeakProminence,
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
        Select a reflectivity dataset (x vs R) first.
      </div>
    );
  }

  const sl = result?.superlattice;

  return (
    <div style={{ marginTop: 10 }}>
      <ReopenBanner tool="reflectivity-fft" />
      <ReflectivityFftPresetBar t={t} />
      <label className="qzk-field-lbl">Reflectivity channel</label>
      <Select
        options={columns.map((c) => ({ value: String(c.index), label: c.label }))}
        value={String(col)}
        onChange={(e) => setCol(Number(e.target.value))}
      />

      <div style={{ marginTop: 8 }}>
        <Checkbox checked={isNeutron} onChange={setIsNeutron}>
          Neutron (x is Q, Å⁻¹)
        </Checkbox>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto auto",
          gap: "6px 12px",
          marginTop: 10,
          alignItems: "center",
        }}
      >
        {!isNeutron && (
          <>
            <label className="qzk-field-lbl" style={{ margin: 0 }}>
              Wavelength (Å)
            </label>
            <NumberField
              value={wavelength}
              width={88}
              step={0.0001}
              onChange={(v) => setWavelength(Number(v) || 0)}
            />
          </>
        )}
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          {isNeutron ? "Q min" : "2θ min"}
        </label>
        <NumberField
          value={xMin ?? ""}
          width={88}
          placeholder="auto"
          onChange={(v) => setXMin(v.trim() === "" ? null : Number(v))}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          {isNeutron ? "Q max" : "2θ max"}
        </label>
        <NumberField
          value={xMax ?? ""}
          width={88}
          placeholder="auto"
          onChange={(v) => setXMax(v.trim() === "" ? null : Number(v))}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Preprocess
        </label>
        <Select
          options={[...REFLECTIVITY_FFT_PREPROCESS]}
          value={preprocess}
          onChange={(e) => setPreprocess(e.target.value as ReflFftPreprocess)}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Window
        </label>
        <Select options={[...REFLECTIVITY_FFT_WINDOWS]} value={windowFn} onChange={(e) => setWindowFn(e.target.value)} />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Max thickness (nm)
        </label>
        <NumberField value={maxThicknessNm} width={88} onChange={(v) => setMaxThicknessNm(Number(v) || 0)} />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Peak prominence
        </label>
        <NumberField
          value={peakProminence}
          width={88}
          step={0.01}
          onChange={(v) => setPeakProminence(Number(v) || 0)}
        />
      </div>

      <Button variant="primary" size="sm" style={{ marginTop: 12 }} disabled={busy} onClick={() => void compute()}>
        {busy ? "Computing…" : "Compute"}
      </Button>

      {error && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>
          {error}
        </div>
      )}

      {result && (
        <div style={{ marginTop: 12 }}>
          {stale && <OutOfDateNote block>the settings or rows changed after this result. Compute again.</OutOfDateNote>}
          <DataTable
            columns={["thickness (nm)", "± (nm)", "amplitude", "label"]}
            rows={result.thicknesses_nm.map((t, i) => [
              fmt(t),
              result.thickness_uncertainties_nm?.[i] == null ? "—" : fmt(result.thickness_uncertainties_nm[i]),
              fmt(result.amplitudes[i]),
              result.harmonic_labels[i] || "—",
            ])}
          />
          {sl?.detected && (
            <div className="qzk-ds-meta" style={{ marginTop: 8 }}>
              Superlattice: total {fmt(sl.total_thickness_nm)} nm
              {sl.bilayer_period_nm != null && Number.isFinite(sl.bilayer_period_nm) && ` · Λ = ${fmt(sl.bilayer_period_nm)} nm`}
              {sl.n_repeats != null && Number.isFinite(sl.n_repeats) && ` · ${fmt(sl.n_repeats)} repeats`}
              {(sl.suppressed_orders?.length ?? 0) > 0 && ` · suppressed orders ${sl.suppressed_orders.join(", ")}`}
            </div>
          )}
          {sl?.reason && (
            <div className="qzk-ds-meta" style={{ marginTop: 8 }}>
              {sl.detected ? "Why: " : sl.verdict === "matlab" ? "" : "No superlattice claimed: "}
              {sl.reason}.
            </div>
          )}
          {result.thickness_limits_nm && (
            <div className="qzk-ds-meta" style={{ marginTop: 8 }}>
              Resolvable thickness {fmt(result.thickness_limits_nm[0])} to {fmt(result.thickness_limits_nm[1])} nm (2π/Q range to π/dQ).
              {(result.excluded_peaks?.length ?? 0) > 0 && ` Left out: ${result.excluded_peaks?.map((e) => `${fmt(e.thickness_nm)} nm`).join(", ")}.`}
              {result.uncertainty_note ? ` ${result.uncertainty_note}` : ""}
            </div>
          )}
          <Button size="sm" style={{ marginTop: 8 }} onClick={toLibrary} disabled={!!addDisabledReason} title={addDisabledReason ?? undefined}>
            → Library
          </Button>
        </div>
      )}
      <ReflectivityFftBatch active={active} col={col}
        settings={{ isNeutron, wavelength, xMin, xMax, windowFn, preprocess, maxThicknessNm, peakProminence }} />
    </div>
  );
}
