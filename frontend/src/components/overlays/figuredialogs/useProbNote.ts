// The Axis popup's note for a probability scale: values such an axis cannot place are counted, not drawn (P4).

import { useMemo } from "react";

import { probOf } from "../../../lib/axisDialogModel";
import { axisColumns } from "../../../lib/catRefusal";
import { defaultDenseChannels } from "../../../lib/plotdata";
import { probOutsideNote } from "../../../lib/probOutside";
import type { DataStruct } from "../../../lib/types";

export function useProbNote(
  data: DataStruct | undefined,
  scale: Parameters<typeof probOf>[0],
  axis: string,
  xKey: number | null,
  yKeys: readonly number[] | null,
  y2Keys: readonly number[] | null,
): string | null {
  const unit = probOf(scale);
  return useMemo(() => {
    if (!data || !unit || (axis !== "x" && axis !== "y")) return null;
    return probOutsideNote(data, axisColumns({ xKey, yKeys, y2Keys }, axis, defaultDenseChannels(data, xKey)), unit);
  }, [data, unit, axis, xKey, yKeys, y2Keys]);
}
