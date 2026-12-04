import { describe, expect, it } from "vitest";

import { arcPoints } from "../components/Stage/smithDraw";
import { SMITH_VALUES, gammaOfCells, gammaOfZ, readSmithOptions, smithCaption, smithGrid, smithNote, smithRefusal, swrOfGamma, zOfGamma } from "./smithOptions";

const close = (a: readonly number[] | null, b: readonly number[]) => {
  expect(a).not.toBeNull();
  a!.forEach((v, i) => expect(v).toBeCloseTo(b[i], 12));
};

describe("Gamma = (z - 1) / (z + 1), against hand-computed values", () => {
  it("matched load z = 1 is the centre", () => close(gammaOfZ(1, 0), [0, 0]));
  it("short circuit z = 0 is -1", () => close(gammaOfZ(0, 0), [-1, 0]));
  it("open circuit z = infinity is +1", () => {
    close(gammaOfZ(Infinity, 0), [1, 0]);
    close(gammaOfZ(1, Infinity), [1, 0]);
  });
  it("z = 1 + j is 0.2 + 0.4j (upper half)", () => close(gammaOfZ(1, 1), [0.2, 0.4]));
  it("z = 0.5 - 0.5j is -0.2 - 0.4j (lower half)", () => close(gammaOfZ(0.5, -0.5), [-0.2, -0.4]));
  it("z = 2 is 1/3", () => close(gammaOfZ(2, 0), [1 / 3, 0]));
  it("a pure reactance stays on the rim", () => expect(Math.hypot(...(gammaOfZ(0, 1) as [number, number]))).toBeCloseTo(1, 12));
  it("z = -1 is a pole: no Gamma", () => expect(gammaOfZ(-1, 0)).toBeNull());
  it("z(Gamma) is the inverse", () => {
    for (const [r, x] of [[1, 1], [0.5, -0.5], [2, 0], [0.2, 3]]) close(zOfGamma(gammaOfZ(r, x)!), [r, x]);
    expect(zOfGamma([1, 0])[0]).toBe(Infinity);
  });
});

describe("standing-wave ratio (1 + |Gamma|) / (1 - |Gamma|)", () => {
  it("is 1 for a match, 2 for z = 2 and for z = 1/2, infinite on the rim", () => {
    expect(swrOfGamma([0, 0])).toBe(1);
    expect(swrOfGamma(gammaOfZ(2, 0)!)).toBeCloseTo(2, 12);
    expect(swrOfGamma(gammaOfZ(0.5, 0)!)).toBeCloseTo(2, 12);
    expect(swrOfGamma([-1, 0])).toBe(Infinity);
  });
});

describe("the four inputs", () => {
  it("R and X in ohm are divided by Z0 (50 by default)", () => {
    close(gammaOfCells({}, 50, 50).gamma, [0.2, 0.4]);
    close(gammaOfCells({ z0: 75 }, 75, 75).gamma, [0.2, 0.4]);
  });
  it("normalised r and x are not divided", () => close(gammaOfCells({ input: "norm" }, 1, 1).gamma, [0.2, 0.4]));
  it("S11 real and imaginary part are Gamma itself", () => close(gammaOfCells({ input: "s11" }, 0.3, -0.4).gamma, [0.3, -0.4]));
  it("magnitude and angle, in degrees or radians", () => {
    close(gammaOfCells({ input: "mag" }, 0.5, 90).gamma, [0, 0.5]);
    close(gammaOfCells({ input: "mag", radians: true }, 0.5, Math.PI).gamma, [-0.5, 0]);
  });
  it("a wrong choice of input is another point, and the caption says which was read", () => {
    expect(gammaOfCells({ input: "s11" }, 50, 50).outside).toBe(true); // ohm read as S11: far outside the circle
    expect(smithCaption({}, "R", "X")).toBe("z = (R + j X) / Z0, Z0 = 50 \u03a9  \u00b7  \u0393 = (z \u2212 1) / (z + 1)  \u00b7  impedance grid");
    expect(smithCaption({ input: "s11", admittance: true }, "Re", "Im")).toBe("\u0393 = S11 = Re + j Im  \u00b7  admittance grid");
    expect(smithCaption({ input: "mag", radians: true }, "m", "a")).toContain("(rad)");
  });
  it("R < 0 and |Gamma| > 1 (an active device) are the same case: outside, kept for the count, one rule", () => {
    expect(gammaOfCells({ input: "norm" }, -0.5, 0)).toEqual({ gamma: [-3, 0], outside: true });
    expect(gammaOfCells({ input: "s11" }, 1.2, 0).outside).toBe(true);
    expect(gammaOfCells({ input: "mag" }, 1.5, 10).outside).toBe(true);
    expect(gammaOfCells({ input: "norm" }, 0, 3).outside).toBe(false); // R = 0 stays on the rim
    expect(gammaOfCells({ input: "s11" }, 1, 0).outside).toBe(false);
  });
  it("a missing cell has no place", () => {
    expect(gammaOfCells({}, Number.NaN, 5)).toEqual({ gamma: null, outside: false });
    expect(gammaOfCells({}, 5, undefined)).toEqual({ gamma: null, outside: false });
  });
});

describe("the grid", () => {
  const g = smithGrid(false);
  it("circles of constant r: centre r/(1+r), radius 1/(1+r), through (1, 0)", () => {
    for (const c of g.circles) { expect(c.cx + c.r).toBeCloseTo(1, 12); expect(c.cy).toBe(0); }
    expect(g.circles.find((c) => Math.abs(c.r - 0.5) < 1e-12)!.cx).toBeCloseTo(0.5, 12); // r = 1
  });
  it("labels stand where the value is: r = 1 at the centre, r = 0.2 and 5 on the real axis, jx on the rim", () => {
    const at = (t: string) => g.labels.find((l) => l.text === t)!;
    expect(at("1").x).toBeCloseTo(0, 12);
    expect(at("0.2").x).toBeCloseTo(-2 / 3, 12);
    expect(at("5").x).toBeCloseTo(2 / 3, 12);
    expect(at("+j1").y).toBeCloseTo(1, 12);
    expect(at("−j1").y).toBeCloseTo(-1, 12);
  });
  it("the admittance grid is the impedance grid turned by 180 degrees, with the same label values at the turned places", () => {
    const y = smithGrid(true);
    expect(y.circles).toHaveLength(g.circles.length);
    expect(y.arcs).toHaveLength(g.arcs.length);
    y.circles.forEach((c, i) => { expect(c.cx).toBeCloseTo(-g.circles[i].cx, 12); expect(c.cy).toBeCloseTo(-g.circles[i].cy, 12); expect(c.r).toBeCloseTo(g.circles[i].r, 12); });
    y.arcs.forEach((a, i) => { expect(a.cx).toBeCloseTo(-g.arcs[i].cx, 12); expect(a.cy).toBeCloseTo(-g.arcs[i].cy, 12); expect(a.r).toBeCloseTo(g.arcs[i].r, 12); });
    // every sampled point of an admittance arc is the turned point of the impedance arc
    y.arcs.forEach((a, i) => arcPoints(a).forEach((p, k) => { const q = arcPoints(g.arcs[i])[k]; expect(p[0]).toBeCloseTo(-q[0], 9); expect(p[1]).toBeCloseTo(-q[1], 9); }));
    y.labels.forEach((l, i) => { expect(l.x).toBeCloseTo(-g.labels[i].x, 12); expect(l.y).toBeCloseTo(-g.labels[i].y, 12); expect(l.text).toBe(g.labels[i].text); });
  });
});

// The grid by GEOMETRY, for both grids and every value: z = (1 + G) / (1 - G) and y = (1 - G) / (1 + G) of every sampled point carry
// the value the circle or arc is labelled with; an arc starts on the rim and ends at its grid's pole (+1 for z, -1 for y) and stays
// inside the unit circle.
describe.each([false, true])("the grid is what it is labelled, admittance = %s", (admittance) => {
  const grid = smithGrid(admittance);
  const pole = admittance ? -1 : 1;
  const unit = (p: readonly number[]) => Math.hypot(p[0], p[1]);
  /** z (impedance chart) or y (admittance chart) of a Gamma, as [real, imaginary]. */
  const quantity = (p: readonly number[]): [number, number] => {
    const num = admittance ? [1 - p[0], -p[1]] : [1 + p[0], p[1]];
    const den = admittance ? [1 + p[0], p[1]] : [1 - p[0], -p[1]];
    const d = den[0] * den[0] + den[1] * den[1];
    return [(num[0] * den[0] + num[1] * den[1]) / d, (num[1] * den[0] - num[0] * den[1]) / d];
  };
  const atPole = (p: readonly number[]) => Math.abs(p[0] - pole) < 1e-9 && Math.abs(p[1]) < 1e-9;
  it("every circle point is inside the unit circle and has the real part the circle is labelled with", () => {
    SMITH_VALUES.forEach((v, i) => {
      const c = grid.circles[i];
      for (let k = 0; k < 90; k++) {
        const t = (k * 2 * Math.PI) / 90;
        const p = [c.cx + c.r * Math.cos(t), c.cy + c.r * Math.sin(t)];
        expect(unit(p)).toBeLessThanOrEqual(1 + 1e-9);
        if (!atPole(p)) expect(quantity(p)[0]).toBeCloseTo(v, 6);
      }
    });
  });
  it("every arc: both ends on the rim or at the pole, every point inside, every point at the labelled reactance (susceptance)", () => {
    const signed = SMITH_VALUES.flatMap((v) => [v, -v]);
    grid.arcs.forEach((a, i) => {
      const pts = arcPoints(a, 60);
      const ends = [pts[0], pts[pts.length - 1]];
      expect(ends.filter(atPole)).toHaveLength(1);
      const rimEnd = ends.filter((p) => !atPole(p) && Math.abs(unit(p) - 1) < 1e-9);
      expect(rimEnd).toHaveLength(1);
      for (const p of pts) {
        expect(unit(p)).toBeLessThanOrEqual(1 + 1e-9);
        if (!atPole(p)) expect(quantity(p)[1]).toBeCloseTo(signed[i], 6);
      }
      // the label of that arc stands at its rim end, with the value's sign
      const text = `${signed[i] > 0 ? "+" : "−"}j${Math.abs(signed[i])}`;
      const label = grid.labels.find((l) => l.text === text)!;
      expect(Math.hypot(label.x - rimEnd[0][0], label.y - rimEnd[0][1])).toBeLessThan(1e-9);
    });
  });
});

describe("options, note, refusal", () => {
  it("saved options are validated when read", () => {
    expect(readSmithOptions({ input: "x", z0: -5, cols: [1, 1], labelEvery: 0, radians: true })).toEqual({});
    expect(readSmithOptions({ input: "mag", radians: true, z0: 75, cols: [2, 3], labelEvery: 5, labels: 2, admittance: true })).toEqual({ input: "mag", radians: true, z0: 75, cols: [2, 3], labelEvery: 5, labels: 2, admittance: true });
    expect(readSmithOptions({ z0: 50 })).toEqual({}); // the default is not stored
  });
  it("the note counts what is left out, in one set of words for both causes", () => {
    expect(smithNote(0, 0)).toBeNull();
    expect(smithNote(1, 2)).toBe("1 row left out (excluded or filtered); 2 points outside the unit circle (R < 0, or |\u0393| > 1: an active device), not drawn");
  });
  it("needs two columns", () => {
    expect(smithRefusal(10, 1)).toMatch(/two numeric columns/);
    expect(smithRefusal(10, 2)).toBeNull();
  });
});
