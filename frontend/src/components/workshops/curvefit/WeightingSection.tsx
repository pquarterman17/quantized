// Curve Fit — weighting control (Sol GUI audit: connect fitting to the plotted
// error columns). Compact: a mode selector + a column picker for `manual`
// (a 1-sigma column) and `direct` (a weight column, used as w as given), plus
// a non-fatal note when the chosen error column can't be used, and (when
// weighted) Origin's "Scale errors with sqrt(reduced chi^2)" switch. State lives in
// useCurveFit; this is a thin view (workshop pattern, like BumpsSection).

import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import type { Dataset, WeightMode } from "../../../lib/types";

interface Props {
  active: Dataset | null;
  weightMode: WeightMode;
  setWeightMode: (m: WeightMode) => void;
  manualKey: number | null;
  setManualKey: (k: number | null) => void;
  /** Origin's "Scale Error with sqrt(Reduced Chi-Sqr)" (fitting audit #12). */
  scaleErrors: boolean;
  setScaleErrors: (on: boolean) => void;
  /** Whether the primary fit channel has a designated error column. */
  hasYErr: boolean;
  /** Why the designated Y error column cannot weight this fit (zeros, blanks); null when it can. */
  yErrIssue?: string | null;
  weightNote: string | null;
}

export default function WeightingSection(p: Props) {
  const modeOptions: { value: WeightMode; label: string }[] = [
    { value: "none", label: "None (unweighted)" },
    { value: "yerr", label: p.hasYErr ? "Y error column" : "Y error column (none designated)" },
    { value: "poisson", label: "Poisson (√N)" },
    { value: "manual", label: "Manual error column" },
    { value: "direct", label: "Direct (weight column)" },
  ];
  const picksColumn = p.weightMode === "manual" || p.weightMode === "direct";
  const direct = p.weightMode === "direct";
  const cols = p.active
    ? p.active.data.labels.map((lbl, i) => ({ value: String(i), label: lbl }))
    : [];

  return (
    <div style={{ marginTop: 10 }}>
      <label className="qzk-field-lbl">Weighting</label>
      <Select
        aria-label="Weighting"
        options={modeOptions.map((o) => ({ value: o.value, label: o.label }))}
        value={p.weightMode}
        disabled={!p.active}
        onChange={(e) => p.setWeightMode(e.target.value as WeightMode)}
      />
      {picksColumn && (
        <Select
          aria-label={direct ? "Weight column" : "Manual error column"}
          options={[{ value: "", label: direct ? "— pick weight column —" : "— pick error column —" }, ...cols]}
          value={p.manualKey == null ? "" : String(p.manualKey)}
          disabled={!p.active}
          onChange={(e) => p.setManualKey(e.target.value === "" ? null : Number(e.target.value))}
        />
      )}
      {p.weightMode !== "none" && (
        <div style={{ marginTop: 6 }}>
          <Checkbox
            checked={p.scaleErrors}
            disabled={!p.active}
            onChange={p.setScaleErrors}
            title={direct
              ? "Off treats the weights as absolute 1/σ² instead of scaling the errors (Origin's default)"
              : "Off treats the error column as absolute 1σ uncertainties instead of scaling the errors (Origin's default)"}
          >
            Scale errors with √(reduced χ²)
          </Checkbox>
        </div>
      )}
      {p.weightMode === "none" && p.hasYErr && (
        <div className="qzk-helptext" style={{ marginTop: 6 }}>
          {p.yErrIssue
            ? `This plot has a Y uncertainty column, but it cannot weight the fit: ${p.yErrIssue}. The fit uses equal weights.`
            : 'This plot has a Y uncertainty column, but "None" fits with equal weights, so it will not be used. Choose "Y error column" to weight by it.'}
        </div>
      )}
      {p.weightNote && (
        <div className="qzk-helptext" style={{ marginTop: 6, color: "var(--warn)" }}>
          {p.weightNote}
        </div>
      )}
    </div>
  );
}
