// The /api/peaks/find request fields a caller adds to {x, y}: the settings that differ from the route's
// defaults, plus the direction resolved for THIS dataset's own Y column. "Peaks point" is a user setting,
// never a request field: the wire gets `direction: "down"` or nothing. Used by every caller that searches
// without the Peaks panel's own hook (the batch and by-level sections, the Peak analyzer).

import { directionField, resolvePeakDirection, splitPoint, type DirectionChoice, type DirectionSource } from "../../../lib/peakDirection";
import { findOverrides, type PeakFindParams } from "./peakFindParams";
import { spectrumField } from "./peakXrd";

export function findFieldsFor(
  params: PeakFindParams, data: DirectionSource | null | undefined, yKey: number | null,
): { fields: Partial<Omit<PeakFindParams, "point">> & { direction?: "down"; close_neighbours?: true }; choice: DirectionChoice } {
  const choice = resolvePeakDirection(params.point, data, yKey);
  const { rest } = splitPoint(findOverrides(params));
  return { fields: { ...rest, ...directionField(choice.direction), ...spectrumField(data?.metadata) }, choice };
}
