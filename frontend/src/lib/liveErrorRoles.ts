// The error roles an Origin-designating export sends (`.ogs`, `.opj`,
// consolidated CSV). Shared by the lazy export command bodies only, so it
// stays out of the eager bundle.

import { expandComplexForExport } from "./complexConvert";
import type { Dataset, DataStruct } from "./types";

/** `data` as a FILE should carry it: every masked cell (lib/cellMask.ts: a NaN cell whose number waits in the
 *  `__quantized_masked_cells` sidecar, a dense `{ [channel]: [number or ""] }`) holds its number again and the sidecar
 *  is gone. A mask is a statement about analysis, not about the measurement, so an export writes the number, as it does
 *  for an excluded row (an excluded row is exported too). Lives here, not in cellMask.ts, so the export commands that
 *  already share this module pull no further chunk. The same object when nothing is masked. */
export function unmaskedForExport(data: DataStruct, props?: Dataset["columnProps"]): DataStruct {
  return expandComplexForExport(withoutMasks(data, props), props); // a complex column goes out as the pair the file formats know
}

function withoutMasks(data: DataStruct, props?: Dataset["columnProps"]): DataStruct {
  const side = data.metadata?.["__quantized_masked_cells"] as Record<string, unknown> | undefined;
  if (!side) return data;
  const values = data.values.map((row) => row.slice());
  for (const [col, cells] of Object.entries(side)) {
    const c = Number(col);
    if (c >= 0 && Array.isArray(cells)) {
      cells.forEach((v, r) => {
        const code = props?.[c]?.missing?.includes(v as number); // a cell missing by the column's code stays missing in a file (lib/missingCodes.ts)
        if (typeof v === "number" && Number.isFinite(v) && !code && Number.isNaN(values[r]?.[c] ?? Number.NaN)) values[r][c] = v; // still blank: restore
      });
    }
  }
  const { ["__quantized_masked_cells"]: _gone, ...rest } = data.metadata;
  return { ...data, values, metadata: rest };
}

/** The DataStruct an Origin-designating export sends: the user's LIVE error
 *  bindings (`Dataset.errorRoles`) as `metadata.error_roles`, which the writers
 *  read to mark yErr/xErr columns, and the worksheet's "Set As" map
 *  (`Dataset.columnDesignations`) as `metadata.user_column_designations`, which
 *  they read to mark X/Z/Label/Disregard columns (io/_error_roles.py,
 *  io/_column_roles.py).
 *
 *  ALWAYS carries `error_roles` — `[]` included — so the backend's last-resort
 *  label-keyword guess (io/_column_roles.is_error_label) never runs for an
 *  app export: with no live bindings, a parser-declared `error_roles` list is
 *  kept as is, and a dataset with neither sends `[]` (no error columns). */
export function withLiveErrorRoles(ds: Dataset): DataStruct {
  return unmaskedForExport(withRoles(ds), ds.columnProps); // a masked cell is exported with its number
}

function withRoles(ds: Dataset): DataStruct {
  const declared = ds.data.metadata?.error_roles;
  const keepDeclared = !ds.errorRoles && Array.isArray(declared);
  if (keepDeclared && !ds.columnDesignations) return ds.data;
  return {
    ...ds.data,
    metadata: {
      ...ds.data.metadata,
      ...(keepDeclared ? {} : { error_roles: ds.errorRoles ?? [] }),
      ...(ds.columnDesignations ? { user_column_designations: ds.columnDesignations } : {}),
    },
  };
}
