// The bodies of the plot-recipe actions (bundle diet slice 39,
// `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the entry chunk: save,
// delete, rename, duplicate, copy in, apply (by id and by object), confirm, cancel,
// rebind and the two matching reads. Every caller is a lazy chunk (the Recipe
// Manager, the apply dialog, the post-import offers). store/moreActionsLazy.ts is
// the eager proxy; store/plotRecipes.ts keeps the state, the interface and the doc
// comments (and `setPlotRecipes`, which the workspace restore calls).
import type { PlotRecipe } from "../lib/plotRecipe";
import { dedupeWindowTitle } from "../lib/plotview";
import { applyCore, applyCoreWithLibs } from "./plotRecipeApplyLazy";
import type { SliceGet, SliceSet } from "./plotRecipeApply";
import type { PlotRecipesSlice } from "./plotRecipes";

let _recipeSeq = 0;
const nextPlotRecipeId = (): string => `pr-${Date.now().toString(36)}-${++_recipeSeq}`;

// Was a hardcoded `"0"` until vite's `define` supplied a real version. Read
// as a bare global rather than via lib/buildInfo.ts because this module is
// EAGER: measured, importing that module costs 43 B of startup budget and
// this costs 5 B. Provenance-only -- never read back for gating.
declare const __APP_VERSION__: string;
const PLOT_RECIPE_APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0";

export type PlotRecipesRun = Omit<PlotRecipesSlice, "plotRecipes" | "pendingRecipeApplication" | "setPlotRecipes">;

export function createPlotRecipesRun(set: SliceSet, get: SliceGet): PlotRecipesRun {
  // Both confirm actions. The refusals stay synchronous; the re-resolve and
  // apply tail (store/plotRecipeConfirm.ts) rides the apply-core load (bundle
  // diet slice 21). Finding 4: never trust `pending.resolution` as-is -- it
  // was computed at STAGE time and the dataset may have been edited since, so
  // the tail re-resolves against the CURRENT dataset before applying anything.
  const confirmPending = async (partial: boolean): Promise<boolean> => {
    const pending = get().pendingRecipeApplication;
    if (!pending) {
      set({ status: "No pending Plot Recipe application to confirm" });
      return false;
    }
    const dataset = get().datasets.find((d) => d.id === pending.datasetId);
    if (!dataset) {
      set({ pendingRecipeApplication: null, status: `Plot Recipe "${pending.recipe.name}" unavailable: dataset not found` });
      return false;
    }
    const libs = await applyCoreWithLibs();
    return libs.confirmStagedRecipe(set, get, libs, pending, dataset, partial);
  };

  return {
    saveAsPlotRecipe: async (name, datasetId, windowId) =>
      (await applyCore()).saveRecipe(set, get, { name, datasetId, windowId, id: nextPlotRecipeId(), appVersion: PLOT_RECIPE_APP_VERSION }),
    deletePlotRecipe: (id) => {
      if (!get().plotRecipes.some((r) => r.id === id)) return;
      get().recordHistory("Delete Plot Recipe");
      set((s) => ({ plotRecipes: s.plotRecipes.filter((r) => r.id !== id) }));
    },
    renamePlotRecipe: (id, name) => {
      const nm = name.trim();
      if (!nm) return;
      const recipes = get().plotRecipes;
      const src = recipes.find((r) => r.id === id);
      if (!src || src.name === nm) return;
      const otherNames = recipes.filter((r) => r.id !== id).map((r) => r.name);
      const dedupedName = dedupeWindowTitle(nm, otherNames);
      get().recordHistory("Rename Plot Recipe");
      const now = new Date().toISOString();
      set((s) => ({
        plotRecipes: s.plotRecipes.map((r) => (r.id === id ? { ...r, name: dedupedName, modifiedAt: now } : r)),
      }));
    },
    duplicatePlotRecipe: (id) => {
      const state = get();
      const src = state.plotRecipes.find((r) => r.id === id);
      if (!src) return null;
      get().recordHistory("Duplicate Plot Recipe");
      const dedupedName = dedupeWindowTitle(`${src.name} copy`, state.plotRecipes.map((r) => r.name));
      const now = new Date().toISOString();
      const copy: PlotRecipe = { ...structuredClone(src), id: nextPlotRecipeId(), name: dedupedName, createdAt: now, modifiedAt: now };
      set((s) => ({ plotRecipes: [...s.plotRecipes, copy] }));
      return copy.id;
    },
    copyPlotRecipeIn: (recipe) => {
      const state = get();
      const dedupedName = dedupeWindowTitle(recipe.name, state.plotRecipes.map((r) => r.name));
      const now = new Date().toISOString();
      const copy: PlotRecipe = { ...structuredClone(recipe), id: nextPlotRecipeId(), name: dedupedName, createdAt: now, modifiedAt: now };
      get().recordHistory("Copy Plot Recipe to Project");
      set((s) => ({ plotRecipes: [...s.plotRecipes, copy] }));
      return copy.id;
    },
    applyPlotRecipe: async (recipeId, datasetId) => {
      const { resolveApplyOrStage, resolveRecipe } = await applyCoreWithLibs();
      // Finding 4: fall back to the hydrated global list on a project miss
      // (dynamic import, never static -- LAZY-LOADED note), so this composes
      // with matchingPlotRecipes's own both-scope results.
      let recipe = get().plotRecipes.find((r) => r.id === recipeId);
      if (!recipe) recipe = (await import("./globalPlotRecipes")).hydratedGlobalRecipes().find((r) => r.id === recipeId);
      if (!recipe) {
        set({ status: "Plot Recipe unavailable: recipe not found" });
        return false;
      }
      return resolveApplyOrStage(set, get, recipe, datasetId, resolveRecipe);
    },
    applyPlotRecipeObject: async (recipe, datasetId) => {
      const { resolveApplyOrStage, resolveRecipe } = await applyCoreWithLibs();
      return resolveApplyOrStage(set, get, recipe, datasetId, resolveRecipe);
    },
    confirmPendingRecipeApplication: () => confirmPending(false),
    confirmPendingRecipeApplicationPartial: () => confirmPending(true),
    cancelPendingRecipeApplication: () => {
      const cancelled = get().pendingRecipeApplication;
      set({ pendingRecipeApplication: null });
      cancelled?.onCancel?.(); // F4.2c: take back a transformation run only for this preview
    },
    rebindPendingRecipePanel: async (panel, binding) => {
      const { rebindPendingPanel, resolveRecipe } = await applyCoreWithLibs();
      rebindPendingPanel(set, get, panel, binding, resolveRecipe);
    },
    matchingPlotRecipes: async (dataset) => {
      const candidates = await (await applyCore()).resolvedCandidates(get, dataset);
      const clean: PlotRecipe[] = [];
      const partial: PlotRecipe[] = [];
      for (const { recipe, resolution } of candidates) {
        (resolution.unmatched.length === 0 ? clean : partial).push(recipe);
      }
      return [...clean, ...partial];
    },
    cleanMatchingPlotRecipe: async (dataset) => {
      // FINDING 6 (code-review, perf): shares `resolvedCandidates`'s ONE
      // resolve-per-candidate pass with `matchingPlotRecipes` above rather
      // than calling it and then re-resolving its first result AGAIN (the
      // old bug -- two `resolveRecipe` calls per candidate that mattered).
      const candidates = await (await applyCore()).resolvedCandidates(get, dataset);
      const clean = candidates.find((c) => c.resolution.unmatched.length === 0);
      return clean ? clean.recipe : null;
    },
  };
}
