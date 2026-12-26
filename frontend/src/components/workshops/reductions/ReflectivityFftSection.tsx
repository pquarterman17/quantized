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
import ToolInputSummary from "../analysisselection/ToolInputSummary";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { ReflectivityFftBatch } from "./ReductionBatchSections";
import { REFLECTIVITY_FFT_PREPROCESS, REFLECTIVITY_FFT_WINDOWS } from "./reflectivityFftOptions";
import { type ReflFftPreprocess, useReflectivityFft } from "./useReflectivityFft";
import { useRevealAfterRun } from "../resultbook/useRevealAfterRun";
import Icon from "../../../lib/Icon";
import { ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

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
    qcMode,
    setQcMode,
    qcText,
    setQcText,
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
        Select a reflectivity dataset (x vs R) first.
      </div>
    );
  }

  const sl = result?.superlattice;
  const ft = result?.film_thickness;

  return (
    <div style={{ marginTop: 10 }}>
      <ReopenBanner tool="reflectivity-fft" />
      <ReflectivityFftPresetBar t={t} />
      <label className="qzk-field-lbl">Reflectivity channel</label>
      <Select aria-label="Reflectivity channel"
        options={columns.map((c) => ({ value: String(c.index), label: c.label }))}
        value={String(col)}
        onChange={(e) => setCol(Number(e.target.value))}
      />
      {/* The rows the FFT reads: the analysis view (excluded and filtered-out rows are left out), said as every other tool says it. */}
      <div style={{ marginTop: 8 }}><ToolInputSummary xKey={null} columns={[col]} ignoreRowRange /></div>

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
            <NumberField aria-label="Wavelength (Å)"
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
        <NumberField aria-label={isNeutron ? "Q min" : "2θ min"}
          value={xMin ?? ""}
          width={88}
          placeholder="auto"
          onChange={(v) => setXMin(v.trim() === "" ? null : Number(v))}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          {isNeutron ? "Q max" : "2θ max"}
        </label>
        <NumberField aria-label={isNeutron ? "Q max" : "2θ max"}
          value={xMax ?? ""}
          width={88}
          placeholder="auto"
          onChange={(v) => setXMax(v.trim() === "" ? null : Number(v))}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Preprocess
        </label>
        <Select aria-label="Preprocess"
          options={[...REFLECTIVITY_FFT_PREPROCESS]}
          value={preprocess}
          onChange={(e) => setPreprocess(e.target.value as ReflFftPreprocess)}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Window
        </label>
        <Select aria-label="Window" options={[...REFLECTIVITY_FFT_WINDOWS]} value={windowFn} onChange={(e) => setWindowFn(e.target.value)} />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Max thickness (nm)
        </label>
        <NumberField aria-label="Max thickness (nm)" value={maxThicknessNm} width={88} onChange={(v) => setMaxThicknessNm(Number(v) || 0)} />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Peak prominence
        </label>
        <NumberField aria-label="Peak prominence"
          value={peakProminence}
          width={88}
          step={0.01}
          onChange={(v) => setPeakProminence(Number(v) || 0)}
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "auto auto", gap: "6px 12px", marginTop: 8, alignItems: "center" }}>
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Refraction correction
        </label>
        <Select aria-label="Refraction correction"
          options={[{ value: "auto", label: "Auto (critical edge from the data)" }, { value: "set", label: "Set Qc" }, { value: "off", label: "Off" }]}
          value={qcMode}
          onChange={(e) => setQcMode(e.target.value as "auto" | "set" | "off")}
        />
        {qcMode === "set" && (
          <>
            <label className="qzk-field-lbl" style={{ margin: 0 }}>
              Qc (Å⁻¹)
            </label>
            <NumberField aria-label="Qc (Å⁻¹)" value={qcText} width={88} placeholder="e.g. 0.0201" onChange={(v) => setQcText(v)} />
          </>
        )}
      </div>

      <Button variant="primary" size="sm" style={{ marginTop: 12 }} disabled={busy} disabledReason={busy && "Still working; wait for it to finish."} onClick={() => { reveal.arm(); void compute(); }}>
        {busy ? "Computing…" : "Compute"}
      </Button>

      {error && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>
          {error}
        </div>
      )}

      {result && (
        <div ref={reveal.ref} style={{ marginTop: 12 }}>
          {stale && <OutOfDateNote block>the settings or rows changed after this result. Compute again.</OutOfDateNote>}
          <div className="qzk-table-static"><DataTable
            columns={["thickness (nm)", "± (nm)", "amplitude", "label"]}
            rows={result.thicknesses_nm.map((t, i) => [
              fmt(t),
              result.thickness_uncertainties_nm?.[i] == null ? "—" : fmt(result.thickness_uncertainties_nm[i]),
              fmt(result.amplitudes[i]),
              result.harmonic_labels[i] || (i === 0 && ft?.claim === "interface_distance" ? "Interface distance" : "—"),
            ])}
          /></div>
          {ft?.message && (
            <div className="qzk-ds-meta" style={{ marginTop: 8 }} data-testid="refl-fft-film-claim">
              {ft.message}
            </div>
          )}
          {(result.unsupported_peaks?.length ?? 0) > 0 && (
            <div className="qzk-ds-meta" style={{ marginTop: 8 }} data-testid="refl-fft-noise-peaks">
              {result.unsupported_peaks?.length} more peak(s) left out of the list: under {result.noise_level_factor ?? 5}× the
              spectrum's median level, so noise rather than a thickness ({result.unsupported_peaks?.map((e) => `${fmt(e.thickness_nm)} nm`).join(", ")}).
            </div>
          )}
          {result.modes && (
            <div className="qzk-ds-meta" style={{ marginTop: 8, color: result.modes.consensus_nm == null ? "var(--danger)" : undefined }}>
              {result.modes.note}
            </div>
          )}
          {result.refraction && (
            <div className="qzk-ds-meta" style={{ marginTop: 8 }}>
              {result.refraction.note}
              {result.refraction.applied && result.refraction.corrected_top_nm != null && result.refraction.uncorrected_top_nm != null
                && ` Strongest peak: ${fmt(result.refraction.corrected_top_nm)} nm corrected, ${fmt(result.refraction.uncorrected_top_nm)} nm uncorrected (Qc ${fmt(result.refraction.critical_q ?? NaN)} Å⁻¹).`}
              {result.refraction.top_nm_at_qc_minus_10pct != null && result.refraction.top_nm_at_qc_plus_10pct != null
                && ` With Qc 10 % lower or higher: ${fmt(result.refraction.top_nm_at_qc_minus_10pct)} / ${fmt(result.refraction.top_nm_at_qc_plus_10pct)} nm.`}
              {result.refraction.points_below_edge_left_out > 0 && ` ${result.refraction.points_below_edge_left_out} point(s) at or below the edge left out.`}
            </div>
          )}
          {(result.warnings ?? []).map((w) => (
            <div key={w} className="qzk-ds-meta" style={{ marginTop: 8 }}>
              {w}
            </div>
          ))}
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
            <span><Icon d={ARROW_RIGHT} label="To" /> Library</span>
          </Button>
        </div>
      )}
      <ReflectivityFftBatch active={active} col={col}
        settings={t.settings} />
    </div>
  );
}
