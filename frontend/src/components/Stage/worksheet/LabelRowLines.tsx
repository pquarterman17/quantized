// The label rows of a customised worksheet header (lib/labelRowsView.ts), one line per row and column, in the sheet's own
// order. A row that has a value anywhere is drawn in EVERY column, so the rows line up across the sheet. A comment or a
// parameter value is edited in place: double-click the line, type, Enter writes it (one undo step), Escape or a click
// elsewhere leaves it as it was. The long name and the units are not lines: they stay in the header's title and role line.

import { useState } from "react";

import type { LabelRow } from "../../../lib/labelRowsView";
import type { DataStruct } from "../../../lib/types";
import SparkLine from "./SparkLine";

export interface LabelLinesProps {
  rows: readonly LabelRow[];
  col: number;
  /** For the sparkline row: the sheet's data, the rows left out, and the column's width in pixels. */
  data: DataStruct;
  drop?: ReadonlySet<number>;
  cellWidth: number;
  onEdit?: (row: LabelRow, col: number, text: string) => void;
}

function Line({ row, col, text, onEdit }: { row: LabelRow; col: number; text: string; onEdit?: LabelLinesProps["onEdit"] }) {
  const [editing, setEditing] = useState(false);
  const editable = !!onEdit && !!row.edit && (row.edit.kind === "comment" || col >= 0);
  const [first, ...rest] = text.split(/\r?\n/);
  const shown = row.edit?.kind === "param" ? (text ? `${row.name}: ${first}` : "") : first;
  if (editing && editable) {
    const done = (value: string) => {
      setEditing(false);
      if (value !== text) onEdit(row, col, value);
    };
    return (
      <input
        className="qz-input"
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        aria-label={`${row.name}, column ${col}`}
        defaultValue={text}
        style={{ width: "100%", fontSize: "var(--type-nano)", padding: "0 2px", height: "1.6em" }}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation(); // the grid's own keys must not act while typing here
          if (e.key === "Enter") done(e.currentTarget.value);
          else if (e.key === "Escape") setEditing(false);
        }}
        onBlur={(e) => done(e.currentTarget.value)}
      />
    );
  }
  return (
    <span
      className="comment"
      data-label-row={row.key}
      title={editable ? `${row.name}${text ? `: ${text}` : ""}\nDouble-click to edit` : text ? `${row.name}: ${text}` : row.name}
      onDoubleClick={editable ? (e) => { e.stopPropagation(); setEditing(true); } : undefined}
    >
      {shown || " "}
      {rest.length > 0 && " …"}
    </span>
  );
}

export default function LabelRowLines({ rows, col, data, drop, cellWidth, onEdit }: LabelLinesProps) {
  return (
    <>
      {rows.filter((r) => r.placement === "line").map((r) =>
        r.key === "spark" ? (
          <SparkLine key={r.key} data={data} col={col} drop={drop} cellWidth={cellWidth} label={`Sparkline of ${col < 0 ? "X" : data.labels[col]}`} />
        ) : (
          <Line key={r.key} row={r} col={col} text={r.text(col)} onEdit={onEdit} />
        ),
      )}
    </>
  );
}
