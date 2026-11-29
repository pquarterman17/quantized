// A plot recipe whose facet is a CSV text column records the column's NAME (it used to record an empty label), and
// applying it to another sheet facets by the text column of that name there, or refuses with the reason. The
// persisted number is a position on the SOURCE sheet and is never reused.

import { describe, expect, it } from "vitest";

import { facetSlices } from "./facet";
import { captureRecipe } from "./plotRecipe";
import { resolveRecipe } from "./plotRecipeMatch";
import { defaultPlotView } from "./plotview";
import { TEXT_FACET_BASE } from "./textFacet";
import type { Dataset } from "./types";
import { useGlobalPlotRecipes } from "../store/globalPlotRecipes";
import { useApp } from "../store/useApp";

const GRP = ["A", "A", "B", "B"];
const SUB = ["x", "y", "x", "y"];
const sheet = (id: string, text: Record<string, string[]>): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [1, 2, 3, 4], values: [[1], [2], [3], [4]], labels: ["val"], units: [""], metadata: { text_columns: text } },
});
const SRC = sheet("src", { grp: GRP, sub: SUB }); // grp = text entry 0, sub = entry 1
const recipeFor = (key: number) => captureRecipe(
  SRC, { ...defaultPlotView(), xKey: null, yKeys: [0], facetKey: key }, null, { id: "r", name: "by text", appVersion: "0" },
);

describe("plot recipe with a text-column facet", () => {
  it("records the column's name, not an empty label", () => {
    const entry = recipeFor(TEXT_FACET_BASE + 1).signature.find((e) => e.role === "facet")!;
    expect(entry.label).toBe("sub");
  });

  it("applies to another sheet by name, even when that sheet orders its text columns differently", () => {
    const other = sheet("other", { aaa: SUB, grp: GRP, sub: SUB }); // grp is entry 1 here, sub is entry 2
    const res = resolveRecipe(recipeFor(TEXT_FACET_BASE), other);
    if (!("resolved" in res)) throw new Error(res.refused);
    expect(res.unmatched).toEqual([]);
    expect(res.resolved.mapping.facetKey).toBe(TEXT_FACET_BASE + 1);
    expect(facetSlices(other.data, res.resolved.mapping.facetKey!).map((s) => s.label)).toEqual(["A", "B"]);
  });

  it("a sheet without that text column is reported with the reason, never facetted by another column", () => {
    const other = sheet("other", { aaa: SUB, sub: SUB });
    const res = resolveRecipe(recipeFor(TEXT_FACET_BASE), other);
    if (!("resolved" in res)) throw new Error(res.refused);
    expect(res.resolved.mapping.facetKey).toBeNull();
    expect(res.unmatched).toEqual(['Facet ("grp")']);
    expect(res.warnings.join("\n")).toContain('this sheet has no text column named "grp"');
  });

  it("through the real store: apply facets the other sheet by the named column, and stages a refusal when it is missing", async () => {
    useGlobalPlotRecipes.setState({ recipes: [], hydrated: true });
    const reset = (ds: Dataset[]) => useApp.setState({
      datasets: ds, activeId: ds[0].id, selectedIds: [ds[0].id], plotWindows: [], focusedWindowId: null, editableFigures: [],
      plotRecipes: [], pendingRecipeApplication: null, composition: null, facetKey: null, history: [], future: [], status: "",
    });
    reset([sheet("other", { aaa: SUB, grp: GRP })]);
    expect(await useApp.getState().applyPlotRecipeObject(recipeFor(TEXT_FACET_BASE), "other")).toBe(true);
    expect(useApp.getState().facetKey).toBe(TEXT_FACET_BASE + 1);
    reset([sheet("none", { aaa: SUB })]);
    await useApp.getState().applyPlotRecipeObject(recipeFor(TEXT_FACET_BASE), "none");
    expect(useApp.getState().pendingRecipeApplication?.resolution.unmatched).toEqual(['Facet ("grp")']);
    expect(useApp.getState().facetKey).toBeNull();
  });
});
