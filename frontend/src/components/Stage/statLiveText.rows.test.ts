// S22: the label row of ANY dataset (Units, a label row of the file), not only an imported page's Comments / Long name.
import { describe, expect, it } from "vitest";

import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { statLabelChoices } from "../../lib/statLabelChoices";
import type { DataStruct } from "../../lib/types";
import { withLiveText } from "./statLiveText";
import type { StatDrawData } from "./statRender";
import type { LevelAxes } from "./statStageLevels";

const data = {
  time: [0, 1], values: [[1, 2], [3, 4], [5, 6]], labels: ["a", "b", "c"], units: ["mV", "mV", "A"],
  metadata: { label_rows: [{ index: 2, role: "label", x: "", cells: ["S1", "S2", "S3"] }, { index: 3, role: "units", x: "", cells: ["", "", ""] }] },
} as unknown as DataStruct;
const axes = { flat: { slots: [0, 1, 2].map((c) => ({ key: `ch:${c}`, n: 2, label: String(c), group: 0 })) } } as unknown as LevelAxes;
const box = { mode: "box", boxes: [{ label: "a" }, { label: "b" }, { label: "c" }], valueLabel: "v", groupLabel: "channel" } as unknown as StatDrawData;
const tick = (live: object) => (withLiveText(box, data, axes, live) as unknown as { tickText?: string[] }).tickText;

describe("the label row of a plain dataset", () => {
  it("Units names the boxes, with a prefix", () => {
    expect(tick({ labelRow: "units", labelPrefix: "in " })).toEqual(["in mV", "in mV", "in A"]);
  });
  it("a label row of the file names them by its index, and an unknown index keeps the column names", () => {
    expect(tick({ labelRow: "row:2" })).toEqual(["S1", "S2", "S3"]);
    expect(tick({ labelRow: "row:9" })).toBeUndefined();
    expect(tick({ labelRow: "row:3" })).toBeUndefined(); // an empty row never names a box
  });
  it("a saved value is validated where it is read", () => {
    expect(cleanDist2Extra({ labelRow: "units", labelPrefix: "x" })).toEqual({ labelRow: "units", labelPrefix: "x" });
    expect(cleanDist2Extra({ labelRow: "row:12" })).toEqual({ labelRow: "row:12" });
    expect(cleanDist2Extra({ labelRow: "row:-1", labelPrefix: "x" })).toEqual({});
    expect(cleanDist2Extra({ labelRow: "param:evil" })).toEqual({});
  });
  it("the choices say which rows have text", () => {
    const c = statLabelChoices(data);
    expect(c.map((x) => [x.value, x.filled])).toEqual([["comments", false], ["long_name", false], ["units", true], ["row:2", true], ["row:3", false]]);
  });
});
