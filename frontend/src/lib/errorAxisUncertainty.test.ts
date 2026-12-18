import { describe, expect, it } from "vitest";

import { inferErrorBindingsFromLabels } from "./errorRoles";

const b = (labels: string[]) => inferErrorBindingsFromLabels(labels).map((e) => [e.channel, e.target, e.axis]);

describe("short uncertainty spellings (sy / σy / sx / σx)", () => {
  it("bind to the Y column they immediately follow", () => {
    expect(b(["M", "sy"])).toEqual([[1, 0, "y"]]);
    expect(b(["R", "T", "sy"])).toEqual([[2, 1, "y"]]);
    expect(b(["M", "σy"])).toEqual([[1, 0, "y"]]);
  });
  it("sx is an X uncertainty", () => {
    expect(b(["M", "sx"])).toEqual([[1, -1, "x"]]);
    expect(b(["M", "\u03c3x"])).toEqual([[1, -1, "x"]]);
  });
  it("fail closed: a lone column, a displacement table, a neighbour that is itself an error stay data", () => {
    expect(b(["sy"])).toEqual([]); // x, sy
    // a bare dx / dy is data (a derivative / difference column), never seeded
    for (const l of [["dy"], ["M", "dy"], ["M", "dx"], ["x", "y", "z", "dx", "dy", "dz"]]) expect(b(l)).toEqual([]);
    expect(b(["M", "sx", "sy"])).toEqual([[1, -1, "x"]]); // sy follows an uncertainty column, not a Y column
    expect(b(["M", "M_err", "sy"])).toEqual([[1, 0, "y"]]);
  });
  it("keeps the established spellings as they were", () => {
    expect(b(["R", "dR"])).toEqual([[1, 0, "y"]]);
    expect(b(["M", "sigma_y"])).toEqual([[1, 0, "y"]]);
  });
});
