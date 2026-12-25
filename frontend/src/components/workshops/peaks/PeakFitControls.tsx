// Peaks workshop — fit controls sub-component. Picks the model + background
// degree + linked-width mode + center constraint, then runs either a
// simultaneous fit (all peaks share one background) or independent per-peak
// fits. Owns only its own form state; the actual fit lives in usePeaks.

import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { Button, Select } from "../../primitives";
import { usePeakComponentsPref } from "../../../store/peakComponentsPref";
import { usePeakWeightPref } from "../../../store/peakWeightPref";
import { usePeakBgPref } from "../../../store/peakBgPref";
import type { PeakFitOptions } from "./peakTypes";

const MODEL_OPTIONS = [
  { value: "Lorentzian", label: "Lorentzian" },
  { value: "Gaussian", label: "Gaussian" },
  { value: "Pseudo-Voigt", label: "Pseudo-Voigt" },
  { value: "Split Pearson VII", label: "Split Pearson VII" },
  { value: "TCH-pV", label: "TCH-pV" },
];

const LINK_OPTIONS = [
  { value: "None", label: "Independent widths" },
  { value: "Shared FWHM", label: "Shared FWHM" },
  { value: "Shared FWHM + eta", label: "Shared FWHM + η" },
];

interface Props {
  disabled: boolean;
  fitting: boolean;
  /** The fit controls' state lives in the panel so a preset can load it. */
  opts: PeakFitOptions;
  onOpts: (opts: PeakFitOptions) => void;
  onFitTogether: (opts: PeakFitOptions) => void;
  onFitEach: (opts: PeakFitOptions) => void;
}

export default function PeakFitControls({ disabled, fitting, opts, onOpts, onFitTogether, onFitEach }: Props) {
  const { model, bgDegree, linkMode, constrain } = opts;
  const setModel = (m: string) => onOpts({ ...opts, model: m });
  const setBgDegree = (n: number) => onOpts({ ...opts, bgDegree: n });
  const setLinkMode = (m: string) => onOpts({ ...opts, linkMode: m });
  const setConstrain = (c: boolean) => onOpts({ ...opts, constrain: c });
  const showParts = usePeakComponentsPref((s) => s.show);
  const setShowParts = usePeakComponentsPref((s) => s.setShow);
  const bgAuto = usePeakBgPref((s) => s.auto);
  const setBgAuto = usePeakBgPref((s) => s.setAuto);
  const weighted = usePeakWeightPref((s) => s.on);
  const setWeighted = usePeakWeightPref((s) => s.setOn);
  const row: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 6,
  };
  const label: React.CSSProperties = {
    fontSize: "var(--font-size-sm)",
    color: "var(--text-faint)",
  };

  return (
    <div style={{ marginTop: 10, borderTop: "1px solid var(--border)", paddingTop: 8 }}>
      <div style={row}>
        <span style={label}>Model</span>
        <Select aria-label="Model"
          options={MODEL_OPTIONS}
          value={model}
          onChange={(e) => setModel(e.target.value)}
        />
      </div>
      <div style={{ ...row, justifyContent: "flex-start" }} title="Fit all together tries background degrees 1 to 6 and keeps the lowest one that still cuts the misfit by at least 5 % per degree, then shows it; unticked, the degree typed below is used as typed.">
        <Checkbox checked={bgAuto} onChange={setBgAuto}>
          <span style={label}>Choose background degree from the data</span>
        </Checkbox>
      </div>
      <div style={row}>
        <span style={label}>Background degree</span>
        <NumberField
          value={bgAuto ? "" : bgDegree}
          placeholder="auto"
          disabled={bgAuto}
          title={bgAuto ? "Chosen from the data by Fit all together; untick the option above to type one." : "The polynomial degree of the background under the peaks."}
          width={56}
          type="number"
          min={0}
          max={6}
          onChange={(v) => {
            const n = Number.parseInt(v, 10);
            if (Number.isFinite(n)) setBgDegree(Math.min(6, Math.max(0, n)));
          }}
        />
      </div>
      <div style={row}>
        <span style={label}>Linked widths</span>
        <Select aria-label="Linked widths"
          options={LINK_OPTIONS}
          value={linkMode}
          onChange={(e) => setLinkMode(e.target.value)}
        />
      </div>
      <div style={{ ...row, justifyContent: "flex-start" }}>
        <Checkbox checked={constrain} onChange={setConstrain}>
          <span style={label}>Constrain centers</span>
        </Checkbox>
      </div>
      <div
        style={{ ...row, justifyContent: "flex-start" }}
        title="Fit all together weights each point by 1/√counts (Poisson) so weak peaks on a scan spanning decades count as much as strong ones; off weights every point equally, and Fit each is not affected."
      >
        <Checkbox checked={weighted} onChange={setWeighted}>
          <span style={label}>Weight by counting statistics</span>
        </Checkbox>
      </div>
      <div style={{ ...row, justifyContent: "flex-start" }} title="Also draw each fitted peak and the baseline under the joint fit, on the graph and in exports, without changing the fit.">
        <Checkbox checked={showParts} onChange={setShowParts}>
          <span style={label}>Show peak components</span>
        </Checkbox>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
        <Button
          variant="primary"
          size="sm"
          disabled={disabled || fitting}
          onClick={() => onFitTogether(opts)}
        >
          {fitting ? "Fitting…" : "Fit all together"}
        </Button>
        <Button
          variant="default"
          size="sm"
          disabled={disabled || fitting}
          onClick={() => onFitEach(opts)}
        >
          Fit each
        </Button>
      </div>
    </div>
  );
}
