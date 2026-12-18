// Curve Fit — Global fit: the Weighting choice and the line saying how the fit would run.
// Same rule as a single fit: each series by its own bound Y uncertainty, or unweighted.

import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import type { GlobalWeightChoice } from "./globalWeighting";
import type { GlobalWeightingState } from "./useGlobalWeighting";

const OPTIONS: { value: GlobalWeightChoice; label: string }[] = [
  { value: "yerr", label: "Y error column (each series' own)" },
  { value: "none", label: "None (unweighted)" },
];

export default function GlobalWeightingRow({ w, weighted }: { w: GlobalWeightingState; weighted: boolean }) {
  return (
    <div style={{ marginTop: 10 }}>
      <label className="qzk-field-lbl">Weighting</label>
      <Select
        aria-label="Weighting"
        options={OPTIONS}
        value={w.choice}
        onChange={(e) => w.setChoice(e.target.value as GlobalWeightChoice)}
      />
      {w.choice !== "none" && weighted && (
        <div style={{ marginTop: 6 }}>
          <Checkbox
            checked={w.scaleErrors}
            onChange={w.setScaleErrors}
            title="Off treats the error columns as absolute 1σ uncertainties instead of scaling the errors (Origin's default)"
          >
            Scale errors with √(reduced χ²)
          </Checkbox>
        </div>
      )}
      <div className="qzk-helptext" style={{ marginTop: 6, color: "var(--text-faint)" }} data-testid="global-weighting-line">
        {w.preview}
      </div>
    </div>
  );
}
