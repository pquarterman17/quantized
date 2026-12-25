// Phase identification ▸ inputs: the peaks, the candidate phases, and how to match them.

import { useEffect, useState } from "react";

import { uploadStructure } from "../../../lib/api/structures";
import { getSubstrates } from "../../../lib/api/substrates";
import { plural } from "../../../lib/phaseIdWording";
import { openFilePicker } from "../../../lib/openFilePicker";
import { useCrystalStructures } from "../../../store/crystalStructures";
import { Button, Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import { usedPeaks, type PeakSourceKind, type ShiftKind } from "./phaseIdInputModel";
import type { PhaseIdentify } from "./usePhaseIdentify";

export function PeakSourceInputs({ p }: { p: PhaseIdentify }) {
  const used = usedPeaks(p.rows, p.off);
  const known = p.rows.some((r) => r.intensity !== null);
  const summary = p.source === "plot" && !p.found
    ? "Peaks are found when you press Identify phases."
    : `${plural(used, "peak")}${p.off.size ? ` of ${p.rows.length}` : ""}${p.rows.some((r) => r.sigma !== null) ? ", with fitted position errors" : ""}${p.rows.length && !known ? ", no intensities" : ""}`;
  return (
    <fieldset className="qz-phid-group">
      <legend>Peaks</legend>
      <Select aria-label="Peaks from" value={p.source} onChange={(e) => p.setSource(e.target.value as PeakSourceKind)}
        options={[
          { value: "fitted", label: `Fitted peaks (${p.fittedCount})` },
          { value: "plot", label: "Find in the plotted pattern" },
          { value: "typed", label: "Typed positions" },
        ]} />
      {p.source === "typed" && (
        <input className="qz-input" aria-label="Peak positions (° 2θ)" value={p.typed} placeholder="2θ in degrees, e.g. 28.44, 47.30, 56.12"
          onChange={(e) => p.setTyped(e.target.value)} />
      )}
      <p className="qzk-ds-meta qz-phid-note" data-testid="phase-id-peaks">{summary}</p>
      {p.rows.length > 0 && (
        <details>
          <summary className="qzk-field-lbl">Choose peaks</summary>
          <div className="qz-phid-peaks">
            <table className="qz-data-table qz-phid-table" aria-label="peaks to identify">
              <thead><tr><th>Use</th><th>2θ (°)</th><th>± (°)</th><th>Intensity</th></tr></thead>
              <tbody>
                {p.rows.map((r, i) => (
                  <tr key={i}>
                    <td><Checkbox checked={!p.off.has(i)} ariaLabel={`Use the peak at ${r.twoTheta.toFixed(3)}°`} onChange={() => p.toggleRow(i)} /></td>
                    <td>{r.twoTheta.toFixed(3)}</td>
                    <td>{r.sigma === null ? "—" : r.sigma.toFixed(4)}</td>
                    <td>{r.intensity === null ? "—" : r.intensity.toPrecision(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </fieldset>
  );
}

export function CandidateInputs({ p }: { p: PhaseIdentify }) {
  const addStructure = useCrystalStructures((s) => s.addStructure);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = async (files: File[]): Promise<void> => {
    if (!files.length) return;
    setLoading(true);
    setError(null);
    const failed: string[] = [];
    for (const f of files) {
      try {
        addStructure(await uploadStructure(f));
      } catch (e) {
        failed.push(`${f.name}: ${e instanceof Error ? e.message : "could not be read"}`);
      }
    }
    setError(failed.join(" · ") || null);
    setLoading(false);
  };
  return (
    <fieldset className="qz-phid-group">
      <legend>Candidate phases</legend>
      <Checkbox checked={p.settings.builtin} onChange={(builtin) => p.patch({ builtin })}>Built-in phases</Checkbox>
      {p.structures.map((s) => (
        <Checkbox key={s.id} checked={s.structure !== null && !p.cifOff.has(s.id)} disabled={!s.structure} onChange={() => p.toggleCif(s.id)} title={s.note ?? undefined}>
          {s.name} (CIF{s.note ? `, ${s.structure ? "positions only" : "not usable"}` : ""})
        </Checkbox>
      ))}
      {p.stickCount > 0 && (
        <Checkbox checked={p.settings.sticks} onChange={(sticks) => p.patch({ sticks })}>{plural(p.stickCount, "reference pattern")} on the graph</Checkbox>
      )}
      <div className="qz-phid-inline">
        <Button size="sm" disabled={loading} onClick={() => openFilePicker((f) => void load(f), ".cif")}>{loading ? "Loading…" : "Add CIF…"}</Button>
      </div>
      {error && <p className="qzk-ds-meta qz-phid-warn" role="alert">{error}</p>}
      <div className="qz-phid-grid">
        <label className="qzk-field-lbl" htmlFor="qz-phid-elements">Elements</label>
        <input id="qz-phid-elements" className="qz-input" value={p.settings.elements} placeholder="any (or e.g. Sr Ti O)"
          title="Only phases made entirely of these elements are searched" onChange={(e) => p.patch({ elements: e.target.value })} />
      </div>
    </fieldset>
  );
}

/** Crystalline substrates by name; an empty list while loading or offline. */
function useSubstrateNames(): string[] {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    getSubstrates()
      .then((r) => { if (live) setNames(r.substrates.filter((s) => s.latticeType !== "amorphous").map((s) => s.name)); })
      .catch(() => undefined); // the choice stays "None"; the search itself reports a dead backend
    return () => { live = false; };
  }, []);
  return names;
}

const SHIFTS: { value: ShiftKind; label: string }[] = [
  { value: "none", label: "None" },
  { value: "zero", label: "Zero error (same everywhere)" },
  { value: "displacement", label: "Sample displacement (∝ cos θ)" },
];

export function MatchInputs({ p }: { p: PhaseIdentify }) {
  const substrates = useSubstrateNames();
  const s = p.settings;
  return (
    <fieldset className="qz-phid-group">
      <legend>Measurement</legend>
      <div className="qz-phid-grid">
        <span className="qzk-field-lbl" id="qz-phid-sample">Sample</span>
        <SegmentedControl aria-labelledby="qz-phid-sample" value={s.texture} onChange={(texture) => p.patch({ texture })}
          options={[{ value: "powder", label: "Powder" }, { value: "single_family", label: "Textured film" }]} />
        <label className="qzk-field-lbl" htmlFor="qz-phid-substrate">Substrate</label>
        <Select id="qz-phid-substrate" value={s.substrate} onChange={(e) => p.patch({ substrate: e.target.value })}
          title="Its peaks are set aside, not matched"
          options={[{ value: "", label: "None" }, ...substrates.map((n) => ({ value: n, label: n }))]} />
        <label className="qzk-field-lbl" htmlFor="qz-phid-lambda">λ</label>
        <NumberField id="qz-phid-lambda" value={s.wavelength} width={90} unit="Å" onChange={(wavelength) => p.patch({ wavelength })} />
        <label className="qzk-field-lbl" htmlFor="qz-phid-tol">Tolerance</label>
        <NumberField id="qz-phid-tol" value={s.tolerance} width={90} step={0.05} unit="° 2θ" onChange={(tolerance) => p.patch({ tolerance })} />
        <label className="qzk-field-lbl" htmlFor="qz-phid-shift">Shift</label>
        <Select id="qz-phid-shift" value={s.shift} options={SHIFTS} onChange={(e) => p.patch({ shift: e.target.value as ShiftKind })} />
        {s.shift !== "none" && (
          <>
            <label className="qzk-field-lbl" htmlFor="qz-phid-maxshift">At most</label>
            <NumberField id="qz-phid-maxshift" value={s.maxShift} width={90} step={0.05} unit="° 2θ" onChange={(maxShift) => p.patch({ maxShift })} />
          </>
        )}
      </div>
      {s.texture === "single_family" && (
        <p className="qzk-ds-meta qz-phid-note">Each phase is matched on one family of planes at a time, such as (001), (002) and (003).</p>
      )}
      {p.axisUnnamed && (
        <Checkbox checked={p.axisSaid} onChange={p.setAxisSaid}>The x axis is 2θ in degrees (the file does not say)</Checkbox>
      )}
      {!p.lambdaRecorded && (
        <Checkbox checked={p.lambdaConfirmed} onChange={p.confirmLambda}>λ = {s.wavelength} Å is right (the file records none)</Checkbox>
      )}
    </fieldset>
  );
}
