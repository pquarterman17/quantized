// The reflectivity curve with its error bars.

import { useMemo } from "react";

import type { PlotPayload } from "../../../lib/plotdata";
import type { DataStruct } from "../../../lib/types";
import SmallUPlot from "../SmallUPlot";

export default function CurvePlot({ curve, height }: { curve: DataStruct; height: number }) {
  const plot = useMemo(() => {
    const [r, dr] = [curve.labels.indexOf("R"), curve.labels.indexOf("dR")];
    const unit = curve.units[r];
    const payload: PlotPayload = {
      data: [curve.time, curve.values.map((row) => (row[r] > 0 ? row[r] : null))],
      series: [{ label: "R", unit }],
      xLabel: "Q", xUnit: "Å⁻¹", yTitle: unit ? "R (counts/s)" : "R",
    };
    return { payload, errorBars: new Map([[1, curve.values.map((row) => (row[r] > 0 ? row[dr] : null))]]) };
  }, [curve]);
  return <SmallUPlot payload={plot.payload} errorBars={plot.errorBars} yLog label="Reflectivity curve" height={height} />;
}
