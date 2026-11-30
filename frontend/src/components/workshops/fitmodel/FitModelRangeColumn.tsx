// The Fit model range section's X picker: which continuous predictor the X window is read on.

import { Select } from "../../primitives";
import type { FitModelRangeState } from "./useFitModelRange";

export default function FitModelRangeColumn({ range }: { range: FitModelRangeState }) {
  if (range.options.length === 0 && range.staleLabel === null) return null;
  const options = [
    ...range.options.map((o) => ({ value: String(o.index), label: o.label })),
    ...(range.staleLabel !== null ? [{ value: "stale", label: `${range.staleLabel} (not a continuous predictor of this model)` }] : []),
  ];
  return (
    <label className="qzk-field-lbl" style={{ margin: "4px 0 0" }}>X range on
      <Select aria-label="X range on" options={options} value={range.col === null ? "stale" : String(range.col)} onChange={(e) => { if (e.target.value !== "stale") range.pick(Number(e.target.value)); }} />
    </label>
  );
}
