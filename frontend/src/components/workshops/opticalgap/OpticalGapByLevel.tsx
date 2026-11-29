// Optical gap "By": the panel's quantities, transition and window applied once
// per level of a categorical column over the picked X / Y (Eg, SE, window, R²,
// points). Display-only: nothing is added to the library.

import { useCallback, useMemo } from "react";

import type { ByLevel } from "../useByPartition";
import ByLevelRunSection from "../byrun/ByLevelRunSection";
import type { ByCell } from "../byrun/useByLevelRun";
import { usePickedBy } from "../byrun/usePlottedPair";
import { fitRangeRefusal, fitRangeSet } from "../../../lib/analysisRangeRule";
import { analysisSelectionData } from "../../../lib/analysisSelection";
import { itemOnPicks, TAUC_RANGE_NOUN, taucMinPoints } from "./opticalGapRows";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { finiteColumns } from "../analysisextras/columnPicks";
import { TAUC_SUMMARY_HEADERS, runTauc, taucOptions, type TaucSettings } from "./opticalGapRun";
import type { OpticalGapState } from "./useOpticalGap";

export default function OpticalGapByLevel({ g }: { g: TaucSettings & Pick<OpticalGapState, "xCol" | "yCol"> }) {
  const { xUnit, signal, percent, thickness, kind, eMin, eMax, xCol, yCol } = g;
  const { active, data, columns } = usePickedBy([xCol, yCol]);
  // The range applies within each level: the levels are cut from the subset's rows, so a level's gap is
  // computed on that level's rows inside the range. A level the range leaves too few points is refused, named.
  const item = useAnalysisSelection((s) => toolSelectionOf(s, "optical-gap")?.items.find((i) => i.datasetId === active?.id));
  const ranged = useMemo(() => (item && fitRangeSet(item) ? itemOnPicks(item, xCol, yCol) : null), [item, xCol, yCol]);
  const rows = useMemo(() => (active && ranged && !fitRangeRefusal(ranged, active.data.time.length, undefined, TAUC_RANGE_NOUN)
    ? analysisSelectionData(active, ranged) : data), [active, ranged, data]);
  const shape = ranged && active ? fitRangeRefusal(ranged, active.data.time.length, undefined, TAUC_RANGE_NOUN) : null;
  const options = useMemo(
    () => taucOptions({ xUnit, signal, percent, thickness, kind, eMin, eMax }),
    [xUnit, signal, percent, thickness, kind, eMin, eMax],
  );
  const run = useCallback(async (level: ByLevel): Promise<ByCell[]> => {
    if (typeof options === "string") throw new Error(options);
    const [x, y] = finiteColumns(level.data, [xCol, yCol]);
    if (ranged && active) {
      const few = fitRangeRefusal(ranged, active.data.time.length, { points: x?.length ?? 0, free: taucMinPoints(options.e_min !== undefined || options.e_max !== undefined), need: "points" }, TAUC_RANGE_NOUN);
      if (few) throw new Error(`Level ${level.label}: ${few}`);
    }
    return (await runTauc(x!, y!, options)).values;
  }, [options, xCol, yCol, ranged, active]);
  return (
    <ByLevelRunSection
      tool="Optical gap"
      active={active}
      data={rows}
      columns={columns}
      headers={TAUC_SUMMARY_HEADERS}
      run={run}
      runKey={`${xCol}|${yCol}|${JSON.stringify(options)}|${JSON.stringify(ranged ? [ranged.range, ranged.rowRange, ranged.rowIds] : null)}`}
      blockedReason={shape ?? (active?.pending ? "wait for the full dataset to load" : typeof options === "string" ? options : null)}
      save={{ toolId: "optical-gap", parameters: { xUnit, signal, percent, thickness, kind, eMin, eMax }, xKey: xCol >= 0 ? xCol : null, yKeys: [yCol] }}
    />
  );
}
