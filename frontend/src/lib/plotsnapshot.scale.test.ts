// A frozen snapshot keeps a series' own colour scale (wave 53) through JSON, and a damaged one is taken off before it is painted.
import { describe, expect, it } from "vitest";

import { resolveColorScale } from "./colorScale";
import { colorScatterFill } from "./colorscatter";
import { freezePlotSnapshot, thawEntries, thawScales, type LivePlotSnapshot } from "./plotsnapshot";
import { sanitizeFrozenBundle } from "./plotsnapshotSanitize";

const scale = resolveColorScale({ levels: 3, min: 0, max: 3, palette: { over: "#ff0000" } }, "viridis", 0, 3);
const live = (): LivePlotSnapshot => ({
  payload: { data: [[0, 1, 2], [10, 20, 30]] as LivePlotSnapshot["payload"]["data"], series: [{ label: "m", unit: "", axis: 0 }], xLabel: "x", xUnit: "" },
  styleList: [undefined], labelList: [undefined], errorBars: new Map(), plotted: [0], hidden: [false],
  colorByColumns: new Map([[1, { channel: 1, z: [0.5, 2.5, 9], colormap: "viridis", lo: 0, hi: 3, scale }]]),
});

describe("a frozen colour scale", () => {
  it("survives the JSON a saved snapshot goes through and paints the same colours", () => {
    const back = sanitizeFrozenBundle(JSON.parse(JSON.stringify(freezePlotSnapshot(live()))))!;
    const spec = thawScales(thawEntries(back.colorByColumns)).get(1)!;
    expect(spec.scale).toEqual(scale);
    const was = live().colorByColumns.get(1)!;
    expect([0, 1, 2].map((i) => colorScatterFill(spec, i))).toEqual([0, 1, 2].map((i) => colorScatterFill(was, i)));
    expect(colorScatterFill(spec, 2)).toBe("rgb(255, 0, 0)"); // 9 is above the range
  });

  it("a damaged one is taken off, so the series reads as the older colormap rule and nothing throws", () => {
    const bad = JSON.parse(JSON.stringify(freezePlotSnapshot(live())));
    bad.colorByColumns[0][1].scale.stops = [1, 2];
    const spec = thawScales(thawEntries(sanitizeFrozenBundle(bad)!.colorByColumns)).get(1)!;
    expect(spec.scale).toBeUndefined();
    expect(colorScatterFill(spec, 0)).toMatch(/^rgb\(/);
  });
});
