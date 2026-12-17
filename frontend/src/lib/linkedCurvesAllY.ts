// "Add all its Y columns" (Layer Contents): every curve one sheet can contribute to a graph.
//
// A sheet with columns designated Y gives each of them (`curvesForDatasets`). A sheet with NO
// designation (a CSV: x, y1, y2) gave only its primary channel there -- right for "overlay
// these datasets, one curve each", wrong for a button that says "all its Y columns": y2 was
// never offered short of picking it by hand. Such a sheet gives every channel it plots by
// default (`defaultDenseChannels`: not an error column, not a spare one), each named
// "sheet: column" like a designated sheet's curves.

import { effectiveDesignations } from "./columnmeta";
import { errorRoleViewDefaults } from "./errorbars";
import { curvesForDatasets } from "./linkedCurves";
import { curveX } from "./perSeriesX";
import { defaultDenseChannels } from "./plotdata";
import type { Dataset, LinkedCurve } from "./types";

export function allYCurves(ds: Dataset, primaryOf: (ds: Dataset) => number | null): LinkedCurve[] {
  const base = curvesForDatasets([ds], primaryOf);
  if (base.length !== 1 || base[0].labelFrom !== "name") return base; // designated Y columns: already all of them
  const n = ds.data.labels.length;
  const des = effectiveDesignations(ds.data, ds.columnDesignations).slice(0, n);
  const errorCols = new Set(errorRoleViewDefaults(ds).hiddenChannels);
  const channels = defaultDenseChannels(ds.data, null).filter((c) => des[c] === undefined && !errorCols.has(c));
  if (channels.length < 2) return base;
  const own = curveX(ds, null);
  return channels.map((c) => ({
    datasetId: ds.id,
    xKey: own[c] ?? null,
    yKey: c,
    label: `${ds.name}: ${ds.data.labels[c] ?? ""}`,
    labelFrom: "nameCol" as const,
  }));
}
