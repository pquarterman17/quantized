// A v1 recipe naming X "2-Theta" must match an XRD dataset whose X lives in `time` (not in `labels`).

import { describe, expect, it } from "vitest";

import { resolveRecipe } from "./plotRecipeMatch";
import type { PlotRecipe } from "./plotRecipe";
import { sanitizeRecipes } from "./plotRecipeIO";
import type { Dataset } from "./types";

const V1 = {
  id: "old-1", name: "XRD from last year", description: "", createdAt: "2026-08-01T00:00:00.000Z", modifiedAt: "2026-08-02T00:00:00.000Z",
  schemaVersion: 1, provenance: { sourceDatasetLabel: "scan.xy", appVersion: "0.20.0" }, technique: "xrd.powder",
  signature: [
    { id: "x0", role: "x", label: "2-Theta", unit: "deg", errorRole: "value", aliases: [] },
    { id: "y0", role: "y", label: "Intensity", unit: "cps", errorRole: "value", aliases: ["I"] },
  ],
  mapping: { xId: "x0", yIds: ["y0"], y2Ids: [], groupId: null, facetId: null, errors: [] },
  visual: { mark: "scatter", xScale: "linear", yScale: "log", plotTemplate: "nature" },
};

function xrd(meta: Record<string, unknown> = {}): Dataset {
  return {
    id: "d1", name: "scan.xrdml",
    data: {
      time: [10, 20, 30], values: [[100], [200], [300]], labels: ["Intensity"], units: ["cps"],
      metadata: { technique: "xrd.powder", x_column_name: "2-Theta", x_column_unit: "deg", ...meta },
    },
  };
}

function recipe(): PlotRecipe {
  const list = sanitizeRecipes([V1]);
  if (list.length !== 1) throw new Error("v1 recipe did not load");
  return list[0];
}

describe("resolveRecipe: X on the time axis", () => {
  it("binds an X entry to the time axis by its name", () => {
    const res = resolveRecipe(recipe(), xrd());
    if (!("resolved" in res)) throw new Error(res.refused);
    expect(res.unmatched).toEqual([]);
    expect(res.resolved.mapping.xKey).toBeNull();
    expect(res.resolved.mapping.yKeys).toEqual([0]);
  });

  it("matches the long name, folded", () => {
    const res = resolveRecipe(recipe(), xrd({ x_column_name: "tt", x_column_long: "2-theta" }));
    if (!("resolved" in res)) throw new Error(res.refused);
    expect(res.unmatched).toEqual([]);
  });

  it("does not match a different X name", () => {
    const res = resolveRecipe(recipe(), xrd({ x_column_name: "Omega" }));
    if (!("resolved" in res)) throw new Error(res.refused);
    expect(res.unmatched).toEqual(['X axis ("2-Theta")']);
  });

  it("applies the unit trap to the time axis", () => {
    const res = resolveRecipe(recipe(), xrd({ x_column_unit: "rad" }));
    if (!("resolved" in res)) throw new Error(res.refused);
    expect(res.unmatched).toEqual(['X axis ("2-Theta")']);
    expect(res.warnings.join(" ")).toContain("unit changed");
  });
});
