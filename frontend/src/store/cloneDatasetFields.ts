// The copy of a worksheet that Duplicate (store/duplicateDatasetRun.ts, a lazy seam) and Duplicate sheet (store/sheetActions.ts) both
// make. Its own module so the second does not statically import the first.

import { cloneDataStruct } from "../lib/dataset";
import type { Dataset } from "../lib/types";

/** The copy of `src` that Duplicate and Duplicate sheet both make: its data and the settings that describe the data, none of its fit,
 *  window or placement. The caller places it (a workbook, a folder) and gives it an id and a name. */
export function cloneDatasetFields(src: Dataset, id: string, name: string): Dataset {
  return {
    id,
    name,
    data: cloneDataStruct(src.data),
    ...(src.raw ? { raw: cloneDataStruct(src.raw) } : {}),
    ...(src.corrections ? { corrections: { ...src.corrections } } : {}),
    ...(src.bgRef ? { bgRef: { ...src.bgRef } } : {}),
    ...(src.notes ? { notes: src.notes } : {}),
    ...(src.tags?.length ? { tags: [...src.tags] } : {}),
    ...(src.group ? { group: src.group } : {}),
    ...(src.formulas?.length ? { formulas: src.formulas.map((f) => ({ ...f })) } : {}),
    ...(src.channelRoles ? { channelRoles: { ...src.channelRoles } } : {}),
    ...(src.channelTypes ? { channelTypes: { ...src.channelTypes } } : {}),
    ...(src.columnDesignations ? { columnDesignations: { ...src.columnDesignations } } : {}),
    ...(src.columnProps ? { columnProps: { ...src.columnProps } } : {}),
    ...(src.hiddenCols ? { hiddenCols: [...src.hiddenCols] } : {}),
    ...(src.frozenCols ? { frozenCols: src.frozenCols } : {}),
    ...(src.frozenRows ? { frozenRows: src.frozenRows } : {}),
    ...(src.labelRows ? { labelRows: [...src.labelRows] } : {}),
    ...(src.colFormulas ? { colFormulas: structuredClone(src.colFormulas) } : {}),
    ...(src.cellRules ? { cellRules: structuredClone(src.cellRules) } : {}),
    ...(src.errorRoles ? { errorRoles: [...src.errorRoles] } : {}), // F5: [] is truthy, carries the O1 marker too
  };
}
