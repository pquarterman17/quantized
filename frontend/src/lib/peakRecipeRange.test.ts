// A Peak analyzer recipe carries the subset range it was saved over (decision 6): storage, file and batch boundaries.
import { beforeEach, describe, expect, it } from "vitest";

import { exportNameKeyed, importNameKeyed } from "./nameKeyedRecipes";
import { parseRecipeSubset, recipeSubsetBatchBlock, recipeWindow } from "./peakRecipeRange";
import { DEFAULT_RECIPE, loadRecipesChecked, PEAK_RECIPE_PLAIN_VERSION, saveRecipe } from "./peakwizard";

beforeEach(() => localStorage.clear());

describe("parseRecipeSubset", () => {
  it("rebuilds the known fields and drops the rest", () => {
    expect(parseRecipeSubset({ x: [1, 5], rows: [2, 9], extra: 1 })).toEqual({ x: [1, 5], rows: [2, 9] });
    expect(parseRecipeSubset(undefined)).toBeUndefined();
  });
  it("refuses a malformed one by name, never half-loads it", () => {
    expect(() => parseRecipeSubset({})).toThrow(/needs an X range or a row range/);
    expect(() => parseRecipeSubset({ x: [1] })).toThrow(/subset\.x/);
    expect(() => parseRecipeSubset({ rows: [1.5, 3] })).toThrow(/subset\.rows/);
    expect(() => parseRecipeSubset({ rows: [-1, 3] })).toThrow(/subset\.rows/);
    expect(() => parseRecipeSubset([1, 2])).toThrow(/not an object/);
  });
});

describe("storage and file", () => {
  it("a recipe saved with a subset reloads with it; one without carries none", () => {
    saveRecipe({ ...DEFAULT_RECIPE, name: "ranged", subset: { x: [2, 4] } });
    saveRecipe({ ...DEFAULT_RECIPE, name: "whole" });
    const { recipes, warnings } = loadRecipesChecked();
    expect(warnings).toEqual([]);
    expect(recipes.find((r) => r.name === "ranged")?.subset).toEqual({ x: [2, 4] });
    expect("subset" in recipes.find((r) => r.name === "whole")!).toBe(false);
  });
  it("a stored recipe with a malformed subset is skipped with the reason, not loaded on the whole data", () => {
    localStorage.setItem("qz.peakRecipes", JSON.stringify([{ ...DEFAULT_RECIPE, name: "bad", subset: { x: "no" } }]));
    const { recipes, warnings } = loadRecipesChecked();
    expect(recipes).toEqual([]);
    expect(warnings[0]?.message).toMatch(/skipped saved peak recipe "bad".*subset\.x/);
  });
  it("round-trips through the recipe file, and a malformed file subset refuses the file", () => {
    saveRecipe({ ...DEFAULT_RECIPE, name: "ranged", subset: { rows: [3, 20] } });
    const out = exportNameKeyed("peak", "ranged");
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    localStorage.clear();
    expect(importNameKeyed("peak", out.text).ok).toBe(true);
    expect(loadRecipesChecked().recipes[0]?.subset).toEqual({ rows: [3, 20] });
    const broken = JSON.stringify({ ...JSON.parse(out.text), subset: { rows: [3] } });
    expect(importNameKeyed("peak", broken).ok).toBe(false);
  });
});

describe("batch", () => {
  it("refuses a recipe saved over rows (row numbers mean other points on each worksheet)", () => {
    expect(recipeSubsetBatchBlock({ name: "r", subset: { rows: [4, 19] } })).toMatch(/rows 5 – 20.*batch cannot apply/);
    expect(recipeSubsetBatchBlock({ name: "r", subset: { x: [1, 2] } })).toBeNull();
    expect(recipeSubsetBatchBlock({ name: "r" })).toBeNull();
  });
  it("narrows the fit range by the saved X range, ends included", () => {
    expect(recipeWindow({ range: { lo: null, hi: null }, subset: { x: [2, 5] } })).toEqual({ lo: 2, hi: 5 });
    expect(recipeWindow({ range: { lo: 3, hi: 9 }, subset: { x: [2, 5] } })).toEqual({ lo: 3, hi: 5 });
    expect(recipeWindow({ range: { lo: 1, hi: null }, subset: undefined })).toEqual({ lo: 1, hi: null });
  });
});

describe("an older release never runs a ranged recipe on the whole data", () => {
  const stored = () => JSON.parse(localStorage.getItem("qz.peakRecipes")!) as { name: string; version: number }[];

  it("a plain recipe keeps the version every release reads; one with a subset is written above it", () => {
    saveRecipe({ ...DEFAULT_RECIPE, name: "plain" });
    saveRecipe({ ...DEFAULT_RECIPE, name: "ranged", subset: { x: [1, 2] } });
    const byName = Object.fromEntries(stored().map((r) => [r.name, r.version]));
    expect(byName.plain).toBe(PEAK_RECIPE_PLAIN_VERSION);
    expect(byName.ranged).toBeGreaterThan(PEAK_RECIPE_PLAIN_VERSION); // a release that reads up to v2 refuses it by number
  });

  it("the recipe file carries the same versions, and the parser reads both", () => {
    saveRecipe({ ...DEFAULT_RECIPE, name: "plain" });
    saveRecipe({ ...DEFAULT_RECIPE, name: "ranged", subset: { x: [1, 2] } });
    const file = (name: string) => { const out = exportNameKeyed("peak", name); if (!out.ok) throw new Error(out.reason); return out.text; };
    expect((JSON.parse(file("plain")) as { version: number }).version).toBe(PEAK_RECIPE_PLAIN_VERSION);
    expect((JSON.parse(file("ranged")) as { version: number }).version).toBeGreaterThan(PEAK_RECIPE_PLAIN_VERSION);
    const texts = [file("plain"), file("ranged")];
    localStorage.clear();
    for (const text of texts) expect(importNameKeyed("peak", text).ok).toBe(true);
    const back = loadRecipesChecked();
    expect(back.warnings).toEqual([]);
    expect(back.recipes.find((r) => r.name === "ranged")?.subset).toEqual({ x: [1, 2] });
    expect(back.recipes.find((r) => r.name === "plain")?.version).toBe(PEAK_RECIPE_PLAIN_VERSION);
  });
});
