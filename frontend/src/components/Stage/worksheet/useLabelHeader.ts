// What the grid header needs to draw the label rows (lib/labelRowsView.ts) and to edit a value in place: the rows that are
// drawn (only for a sheet whose rows were customised; the default view is the header as it always was) and the writers.
// Extracted from WorksheetPane.tsx under the component ceiling.

import { useMemo } from "react";

import { drawnLabelRows, type LabelRow } from "../../../lib/labelRowsView";
import { droppedRows, rowStateIdentity } from "../../../lib/rowstate";
import { editRefusalNotice, isRederived } from "../../../lib/rederived";
import type { Dataset } from "../../../lib/types";
import { setUserParam } from "../../../store/userParamActions";
import { setColumnHeader } from "../../../store/worksheetColumns";

export interface LabelView {
  custom: boolean;
  rows: LabelRow[];
  /** Rows left out of analysis, for the sparkline row (undefined while that row is off or nothing is dropped). */
  drop?: ReadonlySet<number>;
}

export interface LabelHeaderProps {
  labelView?: LabelView;
  /** Write one value of a label row (a comment or a parameter) typed in the header. Absent on a read-only sheet. */
  onEditLabel?: (row: LabelRow, col: number, text: string) => void;
}

export function useLabelHeader(ds: Dataset): LabelHeaderProps {
  const { data, columnProps, labelRows, colFormulas, channelTypes } = ds;
  const labelView = useMemo(
    () => (labelRows ? drawnLabelRows({ data, columnProps, labelRows, colFormulas }, data.labels.map((_, c) => c)) : undefined),
    [data, columnProps, labelRows, colFormulas],
  );
  const spark = labelView?.rows.some((r) => r.key === "spark") === true;
  const [excluded, filter] = rowStateIdentity(ds); // what the dropped rows read: a new reference on any change (lib/rowstate.ts)
  const drop = useMemo(() => (spark ? droppedRows(ds) : undefined), [spark, excluded, filter, data, channelTypes]); // eslint-disable-line react-hooks/exhaustive-deps -- ds changes on every edit; the dropped rows read only these (channelTypes: which filter entries apply)
  const id = ds.id;
  const readOnly = isRederived(ds) ? editRefusalNotice(ds) : null;
  return {
    labelView: labelView && drop && drop.size ? { ...labelView, drop } : labelView,
    onEditLabel: readOnly
      ? undefined
      : (row, col, text) => {
          if (row.edit?.kind === "param") setUserParam(id, row.edit.name, col, text);
          else if (row.edit?.kind === "comment") setColumnHeader(id, col, { comment: text });
        },
  };
}
