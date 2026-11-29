// The ONE naming / order rule for a text group's levels (lib/textGroupNames.ts): codes map back to names, a
// numeric column keeps its values, and the level order is the order of `facetSlices`' panels for the same
// text column (first appearance down the whole sheet).

import { describe, expect, it } from "vitest";

import { facetSlices } from "./facet";
import { withTextGroupData } from "./groupableColumns";
import { TEXT_FACET_BASE } from "./textFacet";
import { groupLevelName, groupNaming, orderedSubgroups, subgroupNames } from "./textGroupNames";
import type { DataStruct } from "./types";

const SG = ["G03", "G01", "G02", "G01", "G03", "G02"];
const data: DataStruct = {
  time: [1, 2, 3, 4, 5, 6], values: SG.map((_, i) => [i]), labels: ["v"], units: [""], metadata: { text_columns: { sg: SG } },
};

describe("textGroupNames", () => {
  it("names codes back, keeps a numeric value untouched, and tolerates a string code", () => {
    const grouped = withTextGroupData(data);
    const naming = groupNaming(grouped, 1);
    expect(naming?.levels).toEqual(["G03", "G01", "G02"]);
    expect([0, 1, 2].map((c) => groupLevelName(naming, c))).toEqual(["G03", "G01", "G02"]);
    expect(groupLevelName(naming, "1")).toBe("G01");
    expect(groupLevelName(naming, 7)).toBe(7);
    expect(groupLevelName(undefined, 3)).toBe(3);
    expect(groupNaming(grouped, 0)).toBeUndefined(); // a real numeric channel has no names
  });

  it("the level order is the facet's panel order for the same text column", () => {
    const grouped = withTextGroupData(data);
    const panels = facetSlices(data, TEXT_FACET_BASE).map((s) => s.label);
    expect(groupNaming(grouped, 1)?.levels).toEqual(panels);
  });

  it("keeps control-chart subgroups in time order (first appearance among the rows used), and names them in it", () => {
    // Code 1 appears first among the rows used, code 0 second (code 0's first sheet row was dropped): the chart's
    // points stay in time order, which its run rules read, not in code order.
    const vals = [5, 6, 7, 8];
    const codes = [1, 0, 1, 0];
    expect(orderedSubgroups(vals, codes)).toEqual({ groups: [[5, 7], [6, 8]], order: [1, 0] });
    expect(subgroupNames({ levels: ["A", "B"], order: [1, 0] })).toEqual(["B", "A"]);
    expect(subgroupNames({ levels: ["A", "B"], order: [0, 1] })).toEqual(["A", "B"]);
    expect(subgroupNames({ levels: ["A", "B"] })).toBeUndefined();
  });
});
