// What the worksheet grid derives from a sheet's text cells, missing-value codes and complex columns, kept out of
// GridViewport.tsx (size ceiling): the footer's counts and a complex cell as text.

import { useMemo } from "react";

import { columnTally } from "../../../lib/cellText";
import { complexCellText } from "../../../lib/complexColumn";
import type { ColumnProps } from "../../../lib/columnProps";
import type { DataStruct } from "../../../lib/types";
import type { CellFormatter } from "./cellFormat";

export function useCellExtras(data: DataStruct, columnProps: Record<number, ColumnProps> | undefined, fmtOf: (col: number) => CellFormatter) {
  const tally = useMemo(() => columnTally(data, columnProps), [data, columnProps]);
  const complexOf = useMemo(() => complexCellText(data, columnProps, fmtOf), [data, columnProps, fmtOf]);
  return { tally, complexOf };
}
