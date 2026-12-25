// When a violin has no density (a group of one value) the stage draws box plots; the exported
// figure is of what is on screen, so it asks for boxes too (it used to ask for violins).

import { describe, expect, it, vi } from "vitest";

import type { StatStageRequest } from "../../lib/statStageBridge";
import { boxStatsClient } from "../../lib/statstage";
import { exportStatStage, type StatStageExportInputs } from "./statStageExport";

const GROUPS = [{ label: "A", values: [1, 2, 3, 4] }, { label: "B", values: [5] }];

async function exported(drawn: "box" | "violin") {
  const boxes = GROUPS.map((g) => boxStatsClient(g.values, 1.5, g.label));
  const draw = drawn === "box"
    ? { mode: "box" as const, boxes, valueLabel: "y", groupLabel: "g" }
    : { mode: "violin" as const, violins: [], boxes, valueLabel: "y", groupLabel: "g" };
  const deliver = vi.fn(async (_r: StatStageRequest) => {});
  const inputs: StatStageExportInputs = {
    mode: "violin", draw, drawFacets: null, groups: GROUPS, indexedGroups: [], valueCol: 0, valueLabel: "y", groupLabel: "g",
    barValueLabel: "y", barStack: false, dist: "norm", bins: "fd", fit: null,
    data: { time: [0, 1, 2, 3, 4], values: [[1], [2], [3], [4], [5]], labels: ["y"], units: [""], metadata: {} },
  };
  await exportStatStage("svg", inputs, undefined, { deliver });
  return deliver.mock.calls[0][0];
}

describe("exporting a violin plot", () => {
  it("exports box plots when the screen fell back to box plots", async () => {
    expect(await exported("box")).toMatchObject({ route: "statplot", spec: { kind: "box", data: [[1, 2, 3, 4], [5]], labels: ["A", "B"] } });
  });

  it("exports violins when violins are on screen", async () => {
    expect(await exported("violin")).toMatchObject({ spec: { kind: "violin" } });
  });
});
