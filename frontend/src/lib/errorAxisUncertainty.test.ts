import { describe, expect, it } from "vitest";

import { inferErrorBindingsFromLabels } from "./errorRoles";

const b = (labels: string[]) => inferErrorBindingsFromLabels(labels).map((e) => [e.channel, e.target, e.axis]);

describe("short uncertainty spellings (sy / dy / sx / dx)", () => {
  it("bind to the Y column they immediately follow", () => {
    expect(b(["M", "sy"])).toEqual([[1, 0, "y"]]);
    expect(b(["R", "T", "dy"])).toEqual([[2, 1, "y"]]);
    expect(b(["M", "σy"])).toEqual([[1, 0, "y"]]);
  });
  it("sx / dx are X uncertainties", () => {
    expect(b(["M", "sx"])).toEqual([[1, -1, "x"]]);
    expect(b(["M", "dx"])).toEqual([[1, -1, "x"]]);
  });
  it("fail closed: a lone column, a displacement table, a neighbour that is itself an error stay data", () => {
    expect(b(["dy"])).toEqual([]); // x, dy
    expect(b(["sy"])).toEqual([]);
    expect(b(["x", "y", "z", "dx", "dy", "dz"])).toEqual([]);
    expect(b(["M", "sx", "sy"])).toEqual([[1, -1, "x"]]); // sy follows an uncertainty column, not a Y column
    expect(b(["M", "M_err", "sy"])).toEqual([[1, 0, "y"]]);
  });
  it("keeps the established spellings as they were", () => {
    expect(b(["R", "dR"])).toEqual([[1, 0, "y"]]);
    expect(b(["M", "sigma_y"])).toEqual([[1, 0, "y"]]);
  });
});
