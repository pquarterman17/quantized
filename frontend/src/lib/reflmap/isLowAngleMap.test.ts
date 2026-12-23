import { describe, expect, it } from "vitest";

import type { Dataset } from "../types";
import { isLowAngleMap, reflMapTarget } from "./isLowAngleMap";

/** A map of `frames` strips of 12 channels, each window centred on `centre(omega)`. */
function ds(omega: (k: number) => number, centre: (om: number) => number = (om) => 2 * om, frames = 6, meta: object = {}): Dataset {
  const values: number[][] = [];
  for (let k = 0; k < frames; k++) {
    for (let j = 0; j < 12; j++) values.push([centre(omega(k)) + (j - 6) * 0.013, omega(k), 1]);
  }
  return {
    id: `d${omega(0)}`, name: "map",
    data: { time: values.map((_, i) => i), labels: ["2Theta", "Omega", "Intensity"], units: ["deg", "deg", "cps"], values, metadata: { is2D: true, mesh_kind: "snapshot", map_shape: [frames, 12], ...meta } },
  } as Dataset;
}

describe("isLowAngleMap", () => {
  it("accepts a low-angle 2theta-omega map", () => {
    expect(isLowAngleMap(ds((k) => 0.2 + 0.1 * k))).toBe(true);
  });

  it("refuses wide-angle maps, maps without a specular ridge, other kinds and small maps", () => {
    expect(isLowAngleMap(ds((k) => 30 + 0.1 * k))).toBe(false);
    expect(isLowAngleMap(ds((k) => 0.2 + 0.1 * k, () => 40))).toBe(false);
    expect(isLowAngleMap(ds((k) => 0.2 + 0.1 * k, undefined, 6, { mesh_kind: "pole" }))).toBe(false);
    expect(isLowAngleMap(ds((k) => 0.2 + 0.1 * k, undefined, 3))).toBe(false);
    expect(isLowAngleMap(ds((k) => 0.2 + 0.1 * k, undefined, 6, { is2D: false }))).toBe(false);
  });

  it("targets the active map, else the first one", () => {
    const [a, b] = [ds((k) => 0.2 + 0.1 * k), ds((k) => 0.3 + 0.1 * k)];
    expect(reflMapTarget([a, b], b.id)).toBe(b);
    expect(reflMapTarget([a, b], null)).toBe(a);
  });
});
