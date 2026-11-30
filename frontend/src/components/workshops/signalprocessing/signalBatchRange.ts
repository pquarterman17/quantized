// The rows one worksheet of a Signal Processing batch reads. The single run reads its subset through `rangedInput`
// (lib/signalRange), which REFUSES a range that is malformed, off the sheet or too short for the operation; the batch
// goes through the same call for every worksheet, so a sheet whose range leaves too few points fails its own row with the
// reason instead of running on a sliver and reading "completed". A batch of worksheets shares one X range and refuses a
// row range (analysisselection/batchRange). With no range set the batch keeps its own row policy.

import { analysisSelectionData, type AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { correctionNeed, rangedInput, signalRangeOf, signalRangeSet, SPECTRAL_NEED } from "../../../lib/signalRange";
import type { DataStruct, Dataset } from "../../../lib/types";
import { batchItemRange } from "../analysisselection/batchRange";
import { SIGNAL_TOOL } from "./useSignalRange";
import { isSpectralOperation, operationLabel, type SignalSettings } from "./signalProcessingModel";

/** The fewest points the configured operation reads (the single run's own `need`). */
export function signalBatchNeed(settings: SignalSettings): number {
  return isSpectralOperation(settings.operation) ? SPECTRAL_NEED : correctionNeed(operationLabel(settings.operation), settings.smoothWindow, settings.detrendOrder);
}

/** `dataset`'s input for the batch, or throws the range's refusal. */
export function signalBatchInput(dataset: Dataset, given: AnalysisSelectionItem, settings: SignalSettings): DataStruct {
  const item = batchItemRange(SIGNAL_TOOL, given);
  const range = signalRangeOf(item);
  if (!signalRangeSet(range)) return analysisSelectionData(dataset, item);
  return rangedInput(dataset, range, signalBatchNeed(settings), "signal range").input;
}
