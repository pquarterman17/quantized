// The X column's name (the long name, not Origin's "A") and its unit as the worksheet header shows it: the stored unit, plus the sampling interval's step ("s Δ0.25") when the X
// was written from one (lib/samplingInterval.ts). A sheet that has an interval also keeps it true under row edits (store/samplingInterval).

import { useEffect } from "react";

import { intervalNote, intervalOf } from "../../../lib/samplingInterval";
import type { Dataset } from "../../../lib/types";

export function useXHead(ds: Dataset): { xName: string; xUnit: string } {
  const interval = intervalOf(ds);
  const has = interval !== undefined;
  useEffect(() => {
    if (has) void import("../../../store/samplingInterval").then((m) => m.ensureIntervalSync(), () => undefined); // a project opened with intervals
  }, [has]);
  const meta = ds.data.metadata;
  return { xName: String(meta?.["x_column_long"] || meta?.["x_column_name"] || "x"), xUnit: String(meta?.["x_column_unit"] ?? "") + intervalNote(interval) };
}
