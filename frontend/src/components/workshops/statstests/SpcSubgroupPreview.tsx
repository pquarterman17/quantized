// Statistical tests workshop — what gaps (blank, excluded or filtered rows) do to the SPC subgroups,
// shown BEFORE the run: the same grouping Run sends (lib/statsTestsSpc spcSubgroups), in the result's words.

import { useMemo } from "react";

import { testRowsOf } from "../../../lib/spcSubgroupRows";
import { subgroupNotes } from "../../../lib/spcSubgroups";
import { spcSubgroups } from "../../../lib/statsTestsSpc";
import type { StatsTestsState } from "./useStatsTests";

export default function SpcSubgroupPreview({ t }: { t: StatsTestsState }) {
  const { inputs, testId, sel } = t;
  const spc = t.params.spc;
  const cut = useMemo(
    () => (inputs?.ok ? spcSubgroups(testId, inputs.data, sel, spc, testRowsOf(inputs)) : null),
    [inputs, testId, sel, spc],
  );
  const notes = typeof cut === "string" ? [cut] : cut?.trace ? subgroupNotes(cut.trace) : [];
  if (notes.length === 0) return null;
  return (
    <div className="qzk-helptext" role="note" aria-label="Subgroup gaps" style={{ marginTop: 6, color: typeof cut === "string" ? "var(--warn)" : "var(--text-faint)" }}>
      {notes.join(" ")}
    </div>
  );
}
