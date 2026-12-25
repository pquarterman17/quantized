import { applyCorrections } from "../lib/api";
import { remapChannelList, type ColumnShift } from "../lib/channelRemap";
import { recomputeFromBaseOrEmpty } from "../lib/formulaInputs";
import { rowStateIdentity } from "../lib/rowstate";
import { bindSignalRecipe, runCorrectionRecipe } from "../lib/signalRecipe";
import type { Dataset } from "../lib/types";
import { shiftForColumnChange } from "./derivedSheetShift";
import type { AppState } from "./useApp";

type SliceGet = () => AppState;

/** Deferred executor for linked worksheet refreshes. Recalculation is an
 * intentional user/debounce action, so its analysis machinery stays out of
 * the startup bundle. */
export async function runDerivedWorksheetRecompute(
  get: SliceGet,
  sheet: Dataset,
): Promise<{ sheet: Dataset; shift: ColumnShift | null }> {
  const sourceId = sheet.derivedFrom?.datasetId;
  const source = sourceId ? get().datasets.find((dataset) => dataset.id === sourceId) : undefined;
  if (!source) throw new Error(`source dataset "${sourceId}" no longer exists`);
  if (source.pending) throw new Error(`source dataset "${source.name}" hasn't fully loaded yet`);
  const sourceErrorRoles = JSON.stringify(source.errorRoles ?? []);
  // An analysis-view recipe also reads the row state (lane IR): an exclusion or
  // filter edited mid-pass must refuse, not commit the old view as current.
  const readsView = sheet.analysisRecipe?.inputRows === "analysis-view";
  const rowStateMoved = (current: Dataset | undefined, before: Dataset | undefined): boolean =>
    readsView && rowStateIdentity(current).some((part, i) => part !== rowStateIdentity(before)[i]);
  const assertInputsUnchanged = () => {
    const currentSource = get().datasets.find((dataset) => dataset.id === sourceId);
    const currentSheet = get().datasets.find((dataset) => dataset.id === sheet.id);
    if (currentSource?.data !== source.data || currentSheet !== sheet || rowStateMoved(currentSource, source) ||
        JSON.stringify(currentSource?.errorRoles ?? []) !== sourceErrorRoles) {
      throw new Error("source or derived worksheet changed while recalculation was running");
    }
  };
  if (sheet.analysisRecipe) {
    if (sheet.analysisRecipe.kind === "spectral") {
      const secondaryId = sheet.analysisRecipe.secondarySource?.datasetId;
      const secondary = secondaryId
        ? get().datasets.find((dataset) => dataset.id === secondaryId)
        : undefined;
      if (secondaryId && !secondary) throw new Error(`second source dataset "${secondaryId}" no longer exists`);
      if (secondary?.pending) throw new Error(`second source dataset "${secondary.name}" hasn't fully loaded yet`);
      const secondaryData = secondary?.data;
      const secondaryBefore = secondary;
      const secondaryErrorRoles = JSON.stringify(secondary?.errorRoles ?? []);
      const { recomputeSpectralWorksheet } = await import("./spectralWorksheetsRun");
      const result = await recomputeSpectralWorksheet(source, sheet, sheet.analysisRecipe, secondary);
      const currentSecondary = secondaryId
        ? get().datasets.find((dataset) => dataset.id === secondaryId)
        : undefined;
      if (secondaryId && (
        currentSecondary?.data !== secondaryData || rowStateMoved(currentSecondary, secondaryBefore) ||
        JSON.stringify(currentSecondary?.errorRoles ?? []) !== secondaryErrorRoles
      )) {
        throw new Error("second source worksheet changed while recalculation was running");
      }
      assertInputsUnchanged();
      return result;
    }
    const recipe = bindSignalRecipe(sheet.analysisRecipe, source.data);
    if (recipe.kind !== "signal-correction") throw new Error("invalid linked correction recipe");
    const own = sheet.formulas?.length ?? 0;
    const before = sheet.data.labels.slice(0, sheet.data.labels.length - own);
    const shifted = shiftForColumnChange(sheet, before, source.data.labels);
    const { raw: input, data: corrected } = await runCorrectionRecipe(recipe, source, (rows) => applyCorrections({
      dataset: rows,
      params: recipe.params,
      ...(source.errorRoles ? { error_bindings: source.errorRoles } : {}),
    }));
    const { data, formulaErrors } = recomputeFromBaseOrEmpty(corrected, shifted.sheet.formulas);
    const errors = shifted.forcedErrors ? { ...formulaErrors, ...shifted.forcedErrors } : formulaErrors;
    const result = {
      sheet: {
        ...shifted.sheet,
        data,
        raw: input, // row-aligned with the output (the source data under the default)
        corrections: recipe.params,
        analysisRecipe: recipe,
        formulaErrors: errors,
        ...(source.errorRoles ? { errorRoles: [...source.errorRoles] } : { errorRoles: undefined }),
      },
      shift: shifted.shift,
    };
    assertInputsUnchanged();
    return result;
  }

  const sourceData = source.data;
  const own = sheet.formulas?.length ?? 0;
  const before = sheet.data.labels.slice(0, sheet.data.labels.length - own);
  const shifted = shiftForColumnChange(sheet, before, sourceData.labels);
  let base = shifted.sheet;
  const { shift, forcedErrors } = shifted;
  const selected = base.corrections?.signalChannels;
  if (selected && shift !== null) {
    base = { ...base, corrections: { ...base.corrections, signalChannels: remapChannelList(selected, shift) } };
  } else if (selected?.some((channel) => before[channel] !== sourceData.labels[channel])) {
    throw new Error("selected signal columns changed");
  }
  const record = base.corrections ?? {};
  const corrected = await applyCorrections({
    dataset: sourceData,
    // A saved record replays as recorded (the rule in store/correctionsRun).
    params: record.isMag ? { momentColumns: "recorded", ...record } : record,
    ...(source.errorRoles ? { error_bindings: source.errorRoles } : {}),
  });
  const { data, formulaErrors } = recomputeFromBaseOrEmpty(corrected, base.formulas);
  const errors = forcedErrors ? { ...formulaErrors, ...forcedErrors } : formulaErrors;
  const result = {
    sheet: {
      ...base,
      data,
      raw: sourceData,
      formulaErrors: errors,
      ...(source.errorRoles ? { errorRoles: [...source.errorRoles] } : {}),
    },
    shift,
  };
  assertInputsUnchanged();
  return result;
}
