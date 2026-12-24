// Every version this build reads loads, resaves, and reads back with the same data; the next version is refused.
import { describe, expect, it } from "vitest";
import { parseWorkspace, serializeWorkspace, WORKSPACE_VERSION_POST_050 } from "./workspace";

const data = { time: [1, 2], values: [[1], ["NaN"]], labels: ["a"], units: [""], metadata: {} };
const doc = (version: number) =>
  JSON.stringify({ format: "quantized-workspace", version, datasets: [{ id: "d", name: "one", data }] });

describe("workspace versions", () => {
  const versions = Array.from({ length: WORKSPACE_VERSION_POST_050 }, (_, i) => i + 1);
  it.each(versions)("version %i loads and round-trips", (version) => {
    const first = parseWorkspace(doc(version));
    const again = parseWorkspace(serializeWorkspace(first));
    expect(again.datasets).toEqual(first.datasets);
    expect(again.datasets[0].data.values[1][0]).toBeNaN();
    expect(again.workbooks).toEqual(first.workbooks);
  });

  it("refuses the next version rather than reading part of it", () => {
    expect(() => parseWorkspace(doc(WORKSPACE_VERSION_POST_050 + 1))).toThrow(/unsupported workspace version/);
  });
});
