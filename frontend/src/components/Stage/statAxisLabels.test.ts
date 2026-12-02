// The Stat Stage's titles and fixed Y window from an Origin page: pure helpers, and the ridgeline's proven-hidden
// x title on the draw and in its export request (screen and figure read the one `valueLabel`).
import { describe, expect, it, vi } from "vitest";

import { computeRidgelineDraw, dist2ExportSpec } from "./statDist2Draw";
import { titledLabels, withValueRange } from "./statAxisLabels";
import { canvasYDomain } from "./statExportDomain";
import type { StatDrawData } from "./statRender";

vi.mock("../../lib/api/statsDist2", () => ({
  statsRidgeline: vi.fn(async () => ({ domain: [0, 1], groups: [] })),
  statsMarginal: vi.fn(),
}));

describe("titledLabels", () => {
  it("replaces only with decoded non-empty text, per kind", () => {
    expect(titledLabels("box", { xTitle: "Depth", yTitle: "Range" }, "A, B, C", "channel")).toEqual({ valueLabel: "Range", groupLabel: "Depth" });
    expect(titledLabels("violin", { xTitle: "", yTitle: "Range" }, "v", "channel")).toEqual({ valueLabel: "Range", groupLabel: "channel" });
    expect(titledLabels("histogram", { xTitle: "Value", yTitle: "Counts" }, "v", "g")).toEqual({ valueLabel: "Value", groupLabel: "g" });
    expect(titledLabels("paired", { yTitle: "Y" }, "v", "g").valueLabel).toBe("Y");
    expect(titledLabels("qq", { xTitle: "X", yTitle: "Y" }, "v", "g")).toEqual({ valueLabel: "v", groupLabel: "g" });
    expect(titledLabels("box", undefined, "v", "g")).toEqual({ valueLabel: "v", groupLabel: "g" });
  });
});

describe("withValueRange and the export's y domain", () => {
  const box = { mode: "box", boxes: [], valueLabel: "v", groupLabel: "g" } as unknown as StatDrawData;
  it("fixes a box or violin draw's Y window, and the export carries the same window", () => {
    const d = withValueRange(box, [-0.5, 3.5]);
    expect(d).toMatchObject({ view: { y: [-0.5, 3.5] } });
    expect(canvasYDomain(d, null)).toEqual([-0.5, 3.5]);
    const v = withValueRange({ mode: "violin", violins: [], valueLabel: "v", groupLabel: "g" } as unknown as StatDrawData, [0, 2]);
    expect(canvasYDomain(v, null)).toEqual([0, 2]);
  });
  it("leaves other kinds and an absent range alone", () => {
    expect(withValueRange(box, null)).toBe(box);
    const strip = { mode: "strip" } as unknown as StatDrawData;
    expect(withValueRange(strip, [0, 1])).toBe(strip);
  });
});

describe("a ridgeline whose x title Origin hides", () => {
  const groups = [{ label: "B", values: [1, 2, 3] }, { label: "C", values: [2, 3, 4] }];
  it("draws and exports no x title; a typed title and the default still win/stay", async () => {
    const hidden = await computeRidgelineDraw(groups, "value", 2, "scott", false, undefined, { xTitle: "" });
    expect(hidden.valueLabel).toBe("");
    expect(dist2ExportSpec(hidden, "auto", "pdf")).toMatchObject({ kind: "ridgeline", x_label: "" });
    expect((await computeRidgelineDraw(groups, "value", 2, "scott", false, undefined, { xTitle: "", ridgeTitle: "Mine" })).valueLabel).toBe("Mine");
    expect((await computeRidgelineDraw(groups, "value", 2, "scott")).valueLabel).toBe("value");
  });
});
