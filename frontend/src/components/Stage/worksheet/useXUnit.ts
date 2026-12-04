// The X column's unit as the worksheet header shows it: the stored unit, plus the sampling interval's step ("s Δ0.25") when the X
// was written from one (lib/samplingInterval.ts). A sheet that has an interval also keeps it true under row edits (store/samplingInterval).

import { useEffect } from "react";

import { intervalNote, intervalOf } from "../../../lib/samplingInterval";
import type { Dataset } from "../../../lib/types";

export function useXUnit(ds: Dataset): string {
  const interval = intervalOf(ds);
  const has = interval !== undefined;
  useEffect(() => {
    if (has) void import("../../../store/samplingInterval").then((m) => m.ensureIntervalSync(), () => undefined); // a project opened with intervals
  }, [has]);
  return String(ds.data.metadata?.["x_column_unit"] ?? "") + intervalNote(interval);
}
