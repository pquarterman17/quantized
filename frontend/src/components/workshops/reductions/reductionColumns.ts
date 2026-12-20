// The columns a reduction can read, and the one it starts on: the first column that is a measurement. A reflectivity file
// often lists its Q resolution first (Q, dQ, R, dR): starting on column 1 gave a "thickness" of the resolution column.

import { inferErrorBindings } from "../../../lib/errorRoles";
import type { Dataset } from "../../../lib/types";

export interface ReductionColumn {
  index: number;
  label: string;
  /** An uncertainty or resolution column: still offered, never the default. */
  isError?: boolean;
}

/** Q-resolution names an error role may not cover (a file whose roles the user cleared, or an unrecognised layout). */
const RESOLUTION = new Set(["dq", "dqz", "sigmaq", "resolution"]);

export function reductionColumns(ds: Dataset | null | undefined): ReductionColumn[] {
  if (!ds) return [];
  const errors = new Set((ds.errorRoles ?? inferErrorBindings(ds.data)).map((b) => b.channel));
  return ds.data.labels.map((lab, index) => ({
    index,
    label: lab || `Column ${index + 1}`,
    ...(errors.has(index) || RESOLUTION.has(lab.toLowerCase().replace(/[^a-z]/g, "")) ? { isError: true } : {}),
  }));
}

/** The first measured column, or the first of all when every column is an uncertainty. */
export function defaultReductionColumn(columns: readonly ReductionColumn[]): ReductionColumn | undefined {
  return columns.find((c) => !c.isError) ?? columns[0];
}
