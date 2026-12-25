// The metadata that describes a worksheet's X axis, for the reshapes whose result's X is still a known axis or column
// (lib/worksheetTransforms.ts, lib/worksheetJoin.ts).

import type { DataStruct } from "./types";

/** What describes the X axis: its names, unit and date/clock flags. */
export const X_AXIS_KEYS = ["x_column_name", "x_column_long", "x_column_unit", "time_is_datetime", "time_timezone", "time_is_clock"] as const;

/** `ds`'s own X description, for a result whose X is still that axis. */
export const xAxisOf = (ds: DataStruct): Record<string, unknown> =>
  Object.fromEntries(X_AXIS_KEYS.flatMap((k) => (ds.metadata?.[k] === undefined ? [] : [[k, ds.metadata[k]]])));

/** The X description of a result whose X is column `col` of `ds` (-1 = X). */
export const xFromColumn = (ds: DataStruct, col: number): Record<string, unknown> =>
  col < 0 ? xAxisOf(ds) : { x_column_name: ds.labels[col] ?? "", x_column_unit: ds.units[col] ?? "" };
