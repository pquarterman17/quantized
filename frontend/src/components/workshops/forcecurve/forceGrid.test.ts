// A force volume (io/wsxm_gsi.py) is one long table: filtering on Point must hand
// the force tool that one curve, and its picks must need no change.
import { describe, expect, it } from "vitest";

import { resolveAnalysisInputs, ROW_POLICY } from "../../../lib/analysisInputs";
import type { Dataset } from "../../../lib/types";
import { finiteColumns, pickColumns } from "../analysisextras/columnPicks";
import { guessForcePicks } from "./forceGuess";

const grid: Dataset = {
  id: "g",
  name: "volume.gsi",
  data: {
    time: [0, 1, 2, 0, 1, 2],
    values: [[5, 1, 1, 1], [6, 1, 1, 1], [7, 1, 1, 1], [15, 2, 2, 1], [16, 2, 2, 1], [17, 2, 2, 1]],
    labels: ["Normal force", "Point", "Column", "Row"],
    units: ["V", "", "", ""],
    metadata: { x_column_name: "Z", x_column_unit: "nm", default_trace: "Dots" },
  },
};

describe("one curve of a force volume", () => {
  it("reaches the force tool through the data filter, with Z and the signal picked", () => {
    const picks = guessForcePicks(pickColumns(grid));
    expect(picks).toEqual({ z: -1, defl: 0, retract: null, layout: "trace" });
    const inputs = resolveAnalysisInputs({
      datasets: [{ ...grid, filter: [{ col: 1, kind: "range", min: 2, max: 2 }] }],
      activeId: "g", yKeys: [picks.z, picks.defl], noX: true, policy: ROW_POLICY.analysisView,
    });
    if (!inputs.ok) throw new Error(inputs.reason);
    expect(finiteColumns(inputs.data, [picks.z, picks.defl])).toEqual([[0, 1, 2], [15, 16, 17]]);
  });
});
