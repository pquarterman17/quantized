// The words and numbers of "Do I need this layer?": the layer's own name in the server's sentence, two rows, and the values that
// moved by more than two errors, rounded to the error.

import { describe, expect, it } from "vitest";

import type { LayerCheckResult } from "../../../lib/api/reflectivityLayercheck";
import { checkRows, movedValues, named, STATE_COLOUR } from "./reflWsCheckView";

const names = { layerNames: ["Air", "Nickel", "Oxide", "Silicon"], secondLayerNames: [] as string[] };

const result = (changed: LayerCheckResult["changed"]): LayerCheckResult => ({
  part: { kind: "layer", layer: 2, what: "layer 2", removed: [], values_removed: 3 },
  table: [
    { label: "chi-squared", with: 120, without: 140 },
    { label: "points", with: 160, without: 160 },
    { label: "free values", with: 9, without: 6 },
    { label: "reduced chi-squared", with: 1.0801, without: 1.3105 },
    { label: "BIC", with: 1, without: 2 },
  ],
  verdict: { state: "supported", strength: "strong", message: "Your data support layer 2 (strong).", kind: "quick" },
  error_scale: { judge: true, reduced: 1.08, judge_range: [0.33, 3] },
  changed,
  warnings: [],
  seconds: 1,
  fits: { with: { parameters: [{ name: "L1.roughness", value: 5, stderr: 0.4, vary: true }, { name: "L1.thickness", value: 300, stderr: 0.1, vary: true }] }, without: { parameters: [] } },
});

describe("the layer's own name", () => {
  it("replaces 'layer N' wherever the sentence says it", () => {
    expect(named("Your data support layer 2 (strong). It could be up to about 8 Å thick.", names.layerNames)).toBe("Your data support Oxide (strong). It could be up to about 8 Å thick.");
    expect(named("the thickness of layer 9 is", names.layerNames)).toBe("the thickness of layer 9 is");
  });
});

describe("the table and the moved values", () => {
  it("two rows: how many values were fitted and the reduced chi-squared", () => {
    expect(checkRows(result([]))).toEqual([
      { label: "Fitted values", with: "9", without: "6" },
      { label: "Reduced chi-squared", with: "1.08", without: "1.31" },
    ]);
  });

  it("lists only values moved by more than two errors, at most three, in the layer's words and rounded to the error", () => {
    const moved = movedValues(
      result([
        { name: "L1.roughness", now: "L1.roughness", with: 5.0, without: 9.04, units: 10 },
        { name: "L1.thickness", now: "L1.thickness", with: 300, without: 300.05, units: 0.5 },
        { name: "background", now: "background", with: 1e-14, without: 2e-14, units: null },
      ]),
      names,
    );
    expect(moved).toEqual(["Nickel roughness 5.0 to 9.0 Å"]);
  });
});

describe("the three states", () => {
  it("are three different calm colours, none of them the colour of an error", () => {
    expect(new Set(Object.values(STATE_COLOUR)).size).toBe(3);
    for (const c of Object.values(STATE_COLOUR)) expect(c).not.toMatch(/danger|error|red/);
  });
});
