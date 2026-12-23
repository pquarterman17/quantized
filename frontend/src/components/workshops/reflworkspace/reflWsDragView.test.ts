// The view changes that came with dragging: the magnetisation angle is a plot only when it varies, and the two stacks' nuclear
// profiles can be told apart in the key when several data sets share the plot.

import { describe, expect, it } from "vitest";

import { constantAngle } from "./reflWsMagPlots";
import { fromFitResult, sldChips, type WsResultLike } from "./reflWsPlots";

const z = [-50, 0, 50, 100, 150];
const A = "stack 1 · 75.0 %";
const B = "stack 2 · 25.0 %";
const mag = (set: string, stack: string, angle: (number | null)[]) => ({ set, stack, z, nuclear: [0, 4e-6, 4e-6, 4e-6, 2e-6], magnetic: [0, 1e-6, 1e-6, 1e-6, 0], angle });
const fit = (sets: string[], angles: (number | null)[][]): WsResultLike => ({
  weighting: "dr",
  curves: sets.flatMap((set) => (["+", "-"] as const).map((spin) => ({ label: `${set}${spin}`, spin, set, q: [0.01, 0.02], r: [1e-2, 1e-3], dr: [1e-4, 1e-4], model: [1e-2, 1e-3], residual: [0, 0] }))),
  sld_profiles: [{ spin: "+", set: sets[0], stack: A, z, sld: [0, 5e-6, 5e-6, 5e-6, 2e-6] }],
  magnetic_profiles: sets.flatMap((set, k) => [mag(set, A, angles[2 * k]), mag(set, B, angles[2 * k + 1])]),
});

describe("the magnetisation angle", () => {
  it("one angle in every magnetic layer is a sentence, whatever it is", () => {
    expect(constantAngle(fromFitResult(fit(["S1"], [[null, 0, 0, 0, null], [null, 0, 0, 0, null]])))).toBe(0);
    expect(constantAngle(fromFitResult(fit(["S1"], [[null, 90, 90, 90, null], [null, 90, 90, 90, null]])))).toBe(90);
  });
  it("angles that differ between the stacks, or along the depth, are a plot", () => {
    expect(constantAngle(fromFitResult(fit(["S1"], [[null, 0, 0, 0, null], [null, 90, 90, 90, null]])))).toBeUndefined();
    expect(constantAngle(fromFitResult(fit(["S1"], [[null, 10, 20, 30, null], [null, 10, 20, 30, null]])))).toBeUndefined();
  });
  it("no magnetic layer at all has nothing to say", () => {
    expect(constantAngle(fromFitResult(fit(["S1"], [[null, null, null, null, null], [null, null, null, null, null]])))).toBeNull();
  });
});

describe("the key of the two stacks' nuclear profiles", () => {
  it("with several data sets the second stack's nuclear line is dashed in the key, so it is told from the first's", () => {
    const chips = sldChips(fromFitResult(fit(["S1", "S2"], [[null, 0, 0, 0, null], [null, 0, 0, 0, null], [null, 0, 0, 0, null], [null, 0, 0, 0, null]])));
    const one = chips.find((c) => c.name.includes("stack 1") && c.ink);
    const two = chips.find((c) => c.name.includes("stack 2") && c.ink);
    expect(one).toBeDefined();
    expect(two).toBeDefined();
    expect(!!one?.dash).toBe(false);
    expect(!!two?.dash).toBe(true);
  });
});
