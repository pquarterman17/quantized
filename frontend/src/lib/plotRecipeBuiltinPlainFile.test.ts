// A built-in technique recipe reads a plain CSV (technique "generic") when every column it names is there by label or
// alias, and refuses -- naming the missing column -- when not; a saved recipe's technique gate is unchanged.
import { describe, expect, it } from "vitest";

import { BUILTIN_PLOT_RECIPES } from "./builtinPlotRecipes";
import { resolveRecipe } from "./plotRecipeMatch";
import type { Dataset } from "./types";

const csv = (labels: string[]): Dataset => ({
  id: "c", name: "plain.csv",
  data: { time: [1, 2, 3], values: labels.length === 1 ? [[1], [2], [3]] : [[1, 4], [2, 5], [3, 6]], labels, units: labels.map(() => ""), metadata: {} },
});
const builtin = (id: string) => BUILTIN_PLOT_RECIPES.find((r) => r.id === `builtin:${id}`)!;

describe("built-in technique recipes on a plain file", () => {
  it("applies the XRD recipe to a CSV that has an Intensity column", () => {
    const res = resolveRecipe(builtin("xrd-theta-2theta"), csv(["Intensity"]));
    expect("resolved" in res).toBe(true);
  });

  it("finds the column by alias (counts)", () => {
    expect("resolved" in resolveRecipe(builtin("xrd-theta-2theta"), csv(["counts"]))).toBe(true);
  });

  it("refuses with the missing column named when the file has none of its labels", () => {
    const res = resolveRecipe(builtin("mh-loop"), csv(["x", "signal"]));
    expect("refused" in res && res.refused).toMatch(/no column .*Moment.* \(or moment, dc moment/);
  });

  it("a non-generic technique mismatch is still refused outright", () => {
    const ds = csv(["Moment"]);
    ds.data.metadata = { technique: "xrd.powder" };
    const res = resolveRecipe(builtin("mh-loop"), ds);
    expect("refused" in res && res.refused).toBe("saved for magnetometry.mvsh, not xrd.powder");
  });
});
