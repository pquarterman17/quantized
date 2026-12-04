import { describe, expect, it } from "vitest";

import { COLORMAPS } from "../../../lib/colormap";
import { sceneFromBody } from "./scene3d";

const body = (extra: object) => ({
  x_axis: [0, 1, 2], y_axis: [0, 1], z_grid: [[1, 2, 3], [4, 5, 6]], kind: "surface", fmt: "png", style: "default", title: "", filename: "m", ...extra,
});
const cmapOf = (b: object) => {
  const s = sceneFromBody(body(b) as never);
  if ("error" in s) throw new Error(s.error);
  return s.cmap;
};

describe("a 3-D view reads the look's palette from the export body", () => {
  it("no look: the colormap name, as before", () => {
    expect(cmapOf({ cmap: "magma" })).toBe("magma");
    expect(cmapOf({ cmap: "RdBu_r" })).toBe("rdbu");
  });
  it("a reversed built-in colormap is its table backwards, not viridis", () => {
    expect(cmapOf({ cmap: "viridis_r" })).toEqual([...COLORMAPS.viridis].reverse());
    expect(cmapOf({ cmap: "RdBu" })).toEqual([...COLORMAPS.rdbu].reverse());
  });
  it("the look's stops are the ramp (the export draws the same list)", () => {
    const ramp = cmapOf({ cmap: "viridis", look: { stops: [{ at: 0, color: "#ff0000" }, { at: 1, color: "#0000ff" }] } });
    expect(typeof ramp).not.toBe("string");
    expect((ramp as unknown as number[][])[0]).toEqual([255, 0, 0]);
    expect((ramp as unknown as number[][])[255]).toEqual([0, 0, 255]);
  });
});
