// How a matrix stands against its recorded worksheet source, for the line on the Map tab. Pure: reads the two datasets it is given.

import { blockSourceOf } from "./matrixBlockSource";
import { buildGrid, gridHash } from "./matrixBuild";
import { describeStanding, readMatrixSource, resolveSource, type MatrixSource, type Standing } from "./matrixSource";
import type { Dataset } from "./types";

/** The record and the standing of matrix `ds` against `source` (the worksheet it names, or undefined when it is not in the project),
 *  or null when `ds` has no recorded source. The source is rebuilt exactly as "Update from the worksheet" would. */
export function matrixStanding(ds: Dataset, source: Dataset | undefined): { record: MatrixSource; standing: Standing } | null {
  const record = readMatrixSource(ds.data.metadata);
  if (!record) return null;
  const state = resolveSource(record, source);
  let hash: string | null = null;
  if (state.kind === "ok" && source) {
    const built = buildGrid(blockSourceOf(source), state.spec);
    hash = built.ok ? gridHash(built.grid) : null;
  }
  return { record, standing: describeStanding(record, source, hash) };
}
