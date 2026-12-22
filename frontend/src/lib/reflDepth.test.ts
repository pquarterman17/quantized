import { describe, expect, it } from "vitest";

import { displayCurves, estimateSubstrateZ, mirrorProfile, type DepthCurves } from "./reflDepth";

// An independent error function (Abramowitz-Stegun 7.1.26), so the fixtures share no code with the module.
function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x < 0 ? -y : y;
}

/** An OLD profile: depth from the top of the stack, the ambient first. films: [thickness, sld, roughness of the interface above]. */
function oldProfile(films: [number, number, number][], sub: number, subRough: number, hi: number, n = 4000) {
  const levels = [0, ...films.map((f) => f[1]), sub];
  const rough = [...films.map((f) => f[2]), subRough];
  const at: number[] = [];
  let z = 0;
  films.forEach((f) => {
    at.push(z);
    z += f[0];
  });
  at.push(z);
  const zs = Array.from({ length: n }, (_, i) => -50 + ((hi - -50) * i) / (n - 1));
  const sld = zs.map((x) => levels[0] + at.reduce((s, e, j) => s + (levels[j + 1] - levels[j]) * 0.5 * (1 + erf((x - e) / (Math.max(rough[j], 0.5) * Math.SQRT2))), 0));
  return { z: zs, sld, total: z };
}

describe("estimateSubstrateZ", () => {
  it("finds the surface of a sharp, asymmetric stack exactly (the default 50 A beyond it)", () => {
    const p = oldProfile([[60, 3e-6, 4], [140, 7e-6, 9], [25, -1e-6, 2]], 2.07e-6, 5, 225 + 50);
    expect(estimateSubstrateZ(p.z, p.sld)).toBeCloseTo(p.total, 6);
  });
  it("finds the surface under a rough substrate whose tail reaches far past the padding", () => {
    const p = oldProfile([[120, 6e-6, 3]], 2.07e-6, 30, 120 + 4 * 30);
    expect(Math.abs(estimateSubstrateZ(p.z, p.sld) - p.total)).toBeLessThan(1.5);
  });
});

describe("mirrorProfile and displayCurves", () => {
  const stored = (): DepthCurves => {
    const p = oldProfile([[80, 5e-6, 3], [40, 1e-6, 3]], 2.07e-6, 3, 170, 400);
    return { sld: [{ z: p.z, sld: p.sld }], magnetic: [{ z: p.z, nuclear: p.sld, magnetic: p.sld.map((v) => v / 2), angle: p.sld.map((_, i) => (i % 2 ? null : 10)) }] };
  };
  it("puts the substrate on the left, the surface at zero, and keeps every column in step", () => {
    const c = displayCurves(stored());
    const { z, sld } = c.sld[0];
    expect(c.frame).toBe("substrate");
    expect(z[0]).toBeCloseTo(-50, 6);
    expect(z.every((v, i) => i === 0 || v > z[i - 1])).toBe(true);
    expect(sld[0]).toBeCloseTo(2.07e-6, 9);
    expect(sld[sld.length - 1]).toBeCloseTo(0, 9);
    // 80 + 40 A of film: the ambient interface is 120 A from the substrate surface
    const mid = z.findIndex((v) => v >= 120);
    expect(sld[mid]).toBeCloseTo(2.5e-6, 6);
    expect(c.magnetic?.[0].angle).toHaveLength(z.length);
    expect(c.magnetic?.[0].z).toEqual(z);
  });
  it("round trips: mirroring with the same total twice returns the original", () => {
    const p = { z: [-10, 0, 10, 20], sld: [1, 2, 3, 4] };
    expect(mirrorProfile(mirrorProfile(p, 30, ["sld"]), 30, ["sld"])).toEqual(p);
  });
  it("never converts twice: curves in the new frame come back as the same object, and a second read changes nothing", () => {
    const once = displayCurves(stored());
    expect(displayCurves(once)).toBe(once);
    expect(displayCurves(displayCurves(stored())).sld[0].z).toEqual(once.sld[0].z);
  });
  it("leaves the stored record's numbers alone", () => {
    const s = stored();
    const before = JSON.stringify(s);
    displayCurves(s);
    expect(JSON.stringify(s)).toBe(before);
  });
});
