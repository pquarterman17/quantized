import { runSpectralWorkbench } from "../lib/api/spectralWorkbench";
import { recomputeFromBaseOrEmpty } from "../lib/formulaInputs";
import { lit } from "../lib/macro";
import { recalcNodes, wouldCreateCycle } from "../lib/recalc";
import {
  rebindSpectralSecondarySource,
  type SpectralAnalysisRecipe,
} from "../lib/spectralWorkbench";
import { bindSignalRecipe, dataXUnit, signalRecipeInputData } from "../lib/signalRecipe";
import { secondaryRecipeInputData } from "../lib/spectralSecondaryWindow";
import type { Dataset } from "../lib/types";
import { nextDatasetId } from "./idSeq";
import type { AppState } from "./useApp";

type SliceGet = () => AppState;

/** Lazy implementation for linked spectral outputs; keeps the analysis
 * client and recipe machinery out of the startup bundle. */
export async function recomputeSpectralWorksheet(
  source: Dataset,
  sheet: Dataset,
  recipeInput: SpectralAnalysisRecipe,
  secondary?: Dataset,
): Promise<{ sheet: Dataset; shift: null }> {
  let recipe = bindSignalRecipe(recipeInput, source.data) as SpectralAnalysisRecipe;
  if (recipe.secondarySource) {
    if (!secondary || secondary.id !== recipe.secondarySource.datasetId) {
      throw new Error(`the recorded second input "${recipe.secondarySource.datasetName}" is unavailable`);
    }
    if (secondary.id === source.id) {
      throw new Error("cross-worksheet correlation requires two different worksheets");
    }
    recipe = rebindSpectralSecondarySource(recipe, secondary.data.labels, secondary.data.units, dataXUnit(secondary.data));
  }
  const input = signalRecipeInputData(recipe, source);
  const analyzed = secondary
    ? await runSpectralWorkbench(input, recipe, undefined, false, secondaryRecipeInputData(recipe, secondary))
    : await runSpectralWorkbench(input, recipe);
  const { data, formulaErrors } = recomputeFromBaseOrEmpty(analyzed, sheet.formulas);
  return {
    sheet: {
      ...sheet,
      data,
      raw: input,
      analysisRecipe: recipe,
      formulaErrors,
      errorRoles: undefined,
    },
    shift: null,
  };
}

export async function createSpectralWorksheet(
  get: SliceGet,
  sourceId: string,
  recipe: SpectralAnalysisRecipe,
  pipelineLabel: string,
): Promise<string | null> {
  const source = get().datasets.find((dataset) => dataset.id === sourceId);
  if (!source || source.pending) {
    get().setStatus(!source
      ? "Can't create a spectral worksheet: source dataset not found."
      : "Can't create a spectral worksheet: source data hasn't fully loaded yet.");
    return null;
  }
  const newId = nextDatasetId();
  const reason = wouldCreateCycle(get().datasets, {
    from: recalcNodes.dataset(sourceId),
    to: recalcNodes.dataset(newId),
  });
  if (reason) {
    get().setStatus(`Can't create a spectral worksheet: ${reason}`, "danger");
    return null;
  }
  try {
    let rebound = bindSignalRecipe(recipe, source.data) as SpectralAnalysisRecipe;
    const secondary = rebound.secondarySource
      ? get().datasets.find((dataset) => dataset.id === rebound.secondarySource?.datasetId)
      : undefined;
    if (rebound.secondarySource && (!secondary || secondary.pending)) {
      throw new Error(`the recorded second input "${rebound.secondarySource.datasetName}" is unavailable`);
    }
    if (secondary?.id === source.id) {
      throw new Error("cross-worksheet correlation requires two different worksheets");
    }
    if (secondary) {
      rebound = rebindSpectralSecondarySource(rebound, secondary.data.labels, secondary.data.units, dataXUnit(secondary.data));
    }
    const input = signalRecipeInputData(rebound, source);
    const data = secondary
      ? await runSpectralWorkbench(input, rebound, undefined, false, secondaryRecipeInputData(rebound, secondary))
      : await runSpectralWorkbench(input, rebound);
    const currentSource = get().datasets.find((dataset) => dataset.id === sourceId);
    const currentSecondary = secondary
      ? get().datasets.find((dataset) => dataset.id === secondary.id)
      : undefined;
    if (!currentSource || currentSource.pending || currentSource.data !== source.data ||
        (secondary && (!currentSecondary || currentSecondary.pending || currentSecondary.data !== secondary.data))) {
      get().setStatus("Can't create a spectral worksheet: source data changed while analysis was running.", "danger");
      return null;
    }
    const sourceName = secondary
      ? `${currentSource.name} vs ${currentSecondary!.name}`
      : currentSource.name;
    const created: Dataset = {
      id: newId,
      name: `${sourceName} (${rebound.operation})`,
      data,
      raw: input,
      analysisRecipe: rebound,
      derivedFrom: { datasetId: sourceId, pipeline: pipelineLabel },
      ...(currentSource.workbookId ? { workbookId: currentSource.workbookId } : {}),
      ...(currentSource.folderId ? { folderId: currentSource.folderId } : {}),
    };
    get().addDataset(created);
    get().recordMacro(
      `Create ${pipelineLabel} worksheet from ${currentSource.name}`,
      `qz.createSpectralWorksheet(${lit(currentSource.name)}, ${lit(rebound)})`,
      { kind: "expression", params: { sourceId, recipe: rebound } },
    );
    return created.id;
  } catch (error) {
    get().setStatus(`create spectral worksheet failed: ${error instanceof Error ? error.message : "error"}`, "danger");
    return null;
  }
}
