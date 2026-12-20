// The "→ Library" sheet of a thickness spectrum (film thickness window and
// reflectivity FFT window): one place, so both name their X "Thickness (nm)"
// and their Y "FFT magnitude" the way every other derived sheet names its axes
// (metadata x_column_name / x_column_long / x_column_unit; without them the
// plot titles the X "x" with no unit).

import type { DataStruct } from "../../../lib/types";

export function thicknessSpectrumData(axis: number[], magnitude: number[], metadata: Record<string, unknown>): DataStruct {
  return {
    time: axis,
    values: magnitude.map((v) => [v]),
    labels: ["FFT magnitude"],
    units: ["arb. units"],
    metadata: { ...metadata, x_column_name: "Thickness", x_column_long: "Thickness", x_column_unit: "nm" },
  };
}
