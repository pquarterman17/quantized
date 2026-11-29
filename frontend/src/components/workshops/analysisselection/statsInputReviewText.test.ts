// A group pick may be a CSV text column: an index past the real channels (#1248, lib/groupableColumns).
// The review card names it by its label, never "missing"; an index past the text columns still reads missing.

import { describe, expect, it } from "vitest";

import type { AnalysisInputs } from "../../../lib/analysisInputs";
import { withTextGroupChannels } from "../../../lib/groupableColumns";
import { TEXT_GROUP_DS } from "../textGroupFixture";
import { distributionRows, fitYByXRows, statsTestsRows } from "./statsInputReviewRows";
import { DEFAULT_PARAMS, DEFAULT_SELECTION } from "../../../lib/statsTests";

const inputs = { ok: true, dataset: TEXT_GROUP_DS } as unknown as AnalysisInputs;
const value = (rows: { label: string; value: string }[], label: string) => rows.find((r) => r.label === label)?.value;

describe("By rows name a text-column pick", () => {
  const grp = withTextGroupChannels(TEXT_GROUP_DS).data.labels.indexOf("grp");

  it("Distribution By and Fit Y by X By", () => {
    expect(grp).toBe(2);
    expect(value(distributionRows(inputs, { col: 0, byCol: grp, fit: "none" }), "By")).toBe("grp");
    expect(value(fitYByXRows(inputs, { xCol: 0, yCol: 1, kind: "oneway", order: 1, band: "confidence", byCol: grp + 1 }), "By")).toBe("sub");
  });

  it("an index past every text column still reads missing", () => {
    expect(value(distributionRows(inputs, { col: 0, byCol: 9, fit: "none" }), "By")).toBe("missing");
  });

  it("a stale response / value pick past the real channels reads missing, never a text column's name", () => {
    expect(value(distributionRows(inputs, { col: grp, byCol: null, fit: "none" }), "Column")).toBe("missing");
    expect(value(fitYByXRows(inputs, { xCol: 0, yCol: grp, kind: "oneway", order: 1, band: "confidence", byCol: null }), "Y (response)")).toBe("missing");
    const sel = { ...DEFAULT_SELECTION, x: grp, byCol: grp, groupMode: "category" as const };
    const rows = statsTestsRows(inputs, { testId: "dunnett", sel, params: DEFAULT_PARAMS });
    expect(value(rows, "Value")).toBe("missing");
    expect(value(rows, "Groups by")).toBe("grp");
  });

  it("Statistical tests' Groups by", () => {
    const sel = { ...DEFAULT_SELECTION, x: 0, byCol: grp, groupMode: "category" as const };
    const rows = statsTestsRows(inputs, { testId: "dunnett", sel, params: DEFAULT_PARAMS });
    expect(value(rows, "Groups by")).toBe("grp");
  });
});
