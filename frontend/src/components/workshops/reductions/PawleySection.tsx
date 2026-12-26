import { lazyRegion } from "../../../lib/lazyRegion";
import { kaLinesFromMetadata } from "../../../lib/xrdWavelength";
import { Button, Select } from "../../primitives";
import { DataTable } from "../../primitives/DataTable";
import { NumberField } from "../../primitives/NumberField";
import ToolInputSummary from "../analysisselection/ToolInputSummary";
import AddToReportButton from "../windowreport/AddToReportButton";
import ReopenBanner from "../resultcommit/ReopenBanner";
import StructurePresetPicker from "../structures/StructurePresetPicker";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import type { PawleyField, PawleyTie } from "./pawleyInputs";
import { pawleyVerdict } from "./pawleyInputs";
import { PAWLEY_CENTERING_OPTIONS, PAWLEY_TIE_OPTIONS } from "./pawleyOptions";
import { PawleyBatch } from "./ReductionBatchSections";
import { type PawleyCentering, usePawley } from "./usePawley";
import { useRevealAfterRun } from "../resultbook/useRevealAfterRun";
import Icon from "../../../lib/Icon";
import { ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

const PawleyPresetBar = lazyRegion(() => import("./PawleyPresetBar"), "Presets");

const hint = { marginTop: 10, color: "var(--text-faint)" } as const;
const lbl = { margin: 0 } as const;

const fixed4 = (v: number): string => v.toFixed(4);
const pct = (v: number | null): string => (v == null ? "—" : `${(100 * v).toFixed(2)} %`);

export default function PawleySection() {
  const s = usePawley();
  const reveal = useRevealAfterRun(s.result, s.busy);
  if (!s.active) {
    return <div className="qzk-helptext" style={hint}>Select a powder XRD dataset (2θ vs intensity) first.</div>;
  }

  const grid = {
    display: "grid",
    gridTemplateColumns: "auto auto",
    gap: "6px 12px",
    marginTop: 10,
    alignItems: "center",
  } as const;

  const field = (k: PawleyField, label: string, step: number, disabled = false) => (
    <>
      <label className="qzk-field-lbl" style={lbl}>{label}</label>
      <NumberField
        value={disabled ? s.fields.a : s.fields[k]}
        width={88}
        step={step}
        disabled={disabled}
        aria-label={label}
        onChange={(v) => s.setField(k, v)}
      />
    </>
  );

  const r = s.result;
  const verdict = r ? pawleyVerdict(r, s.fitRefined) : null;
  const range = s.fitRange;
  const ka = kaLinesFromMetadata(s.active.data.metadata);

  return (
    <div style={{ marginTop: 10 }}>
      <ReopenBanner tool="pawley" />
      <PawleyPresetBar s={s} />
      <label className="qzk-field-lbl">Intensity channel</label>
      <Select aria-label="Intensity channel"
        options={s.columns.map((x) => ({ value: String(x.index), label: x.label }))}
        value={String(s.col)}
        onChange={(e) => s.setCol(Number(e.target.value))}
      />
      <div style={{ marginTop: 8 }}><ToolInputSummary xKey={null} columns={[s.col]} ignoreRowRange /></div>

      <label className="qzk-field-lbl" style={{ marginTop: 10 }}>Starting cell</label>
      <StructurePresetPicker onApply={s.applyLattice} disabled={s.busy} />

      <div style={grid}>
        <label className="qzk-field-lbl" style={lbl}>Axes</label>
        <Select aria-label="Axes" options={[...PAWLEY_TIE_OPTIONS]} value={s.tie} onChange={(e) => s.setTie(e.target.value as PawleyTie)} />
        {field("a", "a (Å)", 0.001)}
        {field("b", "b (Å)", 0.001, s.tie !== "none")}
        {field("c", "c (Å)", 0.001, s.tie === "abc")}
        {field("alpha", "α (°)", 0.1)}
        {field("beta", "β (°)", 0.1)}
        {field("gamma", "γ (°)", 0.1)}
        <label className="qzk-field-lbl" style={lbl}>Centering</label>
        <Select aria-label="Centering"
          options={[...PAWLEY_CENTERING_OPTIONS]}
          value={s.symmetry}
          onChange={(e) => s.setSymmetry(e.target.value as PawleyCentering)}
        />
        {field("wavelength", s.wavelengthFromFile ? "Wavelength (Å, from file)" : "Wavelength (Å)", 0.0001)}
        {field("fwhm", "Profile FWHM (°)", 0.01)}
      </div>

      <label className="qzk-field-lbl" style={{ display: "flex", gap: 6, marginTop: 10 }}>
        <input type="checkbox" checked={s.refineCell} onChange={(e) => s.setRefineCell(e.target.checked)} />
        Refine unit cell
      </label>
      <div className="qzk-helptext" style={hint}>
        Local refinement: start close to the true cell; angles are held fixed.
      </div>
      {ka && (
        <div className="qzk-helptext" style={hint}>
          Only the Kα1 line ({ka.ka1_a.toFixed(4)} Å) is used; the file's Kα2 line is not modelled.
        </div>
      )}

      <Button
        variant="primary"
        size="sm"
        style={{ marginTop: 10 }}
        disabled={s.busy || !s.canCompute}
        onClick={() => { reveal.arm(); void s.compute(); }}
      >
        {s.busy ? "Refining…" : "Refine"}
      </Button>

      {/* A disabled button always says why. */}
      {!s.canCompute && s.blockedReason && <div className="qzk-ds-meta" style={hint}>{s.blockedReason}</div>}

      {s.error && <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>{s.error}</div>}

      {r && (
        <div ref={reveal.ref} style={{ marginTop: 12 }}>
          {s.stale && <OutOfDateNote block>the settings or rows changed after this refinement. Refine again.</OutOfDateNote>}
          {verdict && (
            <div className="qzk-ds-meta" role="alert" style={{ marginBottom: 8, color: "var(--danger)" }}>
              {verdict}
            </div>
          )}
          <DataTable
            columns={["result", "value"]}
            rows={[
              ["a", `${fixed4(r.cell[0])} Å`],
              ["b", `${fixed4(r.cell[1])} Å`],
              ["c", `${fixed4(r.cell[2])} Å`],
              ["α, β, γ (fixed)", `${r.cell[3]}°, ${r.cell[4]}°, ${r.cell[5]}°`],
              ["Rwp", pct(r.rwp)],
              ["Rwp (start)", pct(r.rwp_initial)],
              ["Rwp (background only)", pct(r.rwp_background)],
              ...(r.iterations == null
                ? []
                : [["Search", `${r.iterations} iterations${r.converged ? "" : " (limit reached)"}${r.start_searched ? "; from a rescaled start (your cell fitted worse)" : ""}`]]),
              [
                "Reflections",
                range ? `${r.n_peaks} in ${range.min.toFixed(1)}–${range.max.toFixed(1)}°` : String(r.n_peaks),
              ],
            ]}
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            <Button size="sm" onClick={s.toLibrary} disabled={!!s.addDisabledReason} title={s.addDisabledReason ?? undefined}><span><Icon d={ARROW_RIGHT} label="To" /> Library</span></Button>
            <AddToReportButton disabled={!s.reportSource} build={() => s.reportSource?.() ?? null} />
            <Button size="sm" disabled={!!s.referenceLinesBlockedReason}
              title={s.referenceLinesBlockedReason ?? "Add calculated reflection positions as vertical lines on the current graph."}
              onClick={s.addReferenceLines}>Add phase reference lines</Button>
          </div>
        </div>
      )}
      <PawleyBatch active={s.active} col={s.col} fields={s.fields} tie={s.tie} symmetry={s.symmetry} refineCell={s.refineCell} />
    </div>
  );
}
