// "table" under a statistics plot's category axis (plan item 53, S57): which of n / mean / SD / SE / median are printed under each box.
// One `setMarks` patch per change (an empty choice removes the key); a facet grid draws no table, so the checkboxes say so.
import { Checkbox } from "../primitives/Checkbox";
import { TABLE_LABEL, TABLE_ROWS, cleanTableRows, type TableRow } from "../../lib/axisTable";
import type { StatMarks } from "../../lib/plotviewSanitize";

const TITLES: Record<TableRow, string> = {
  n: "Number of values in each group",
  mean: "Mean of each group",
  sd: "Sample standard deviation of each group (n-1)",
  se: "Standard error of the mean of each group",
  median: "Median of each group",
};

export default function StatAxisTableRows({ rows, faceted, setMarks }: { rows: readonly TableRow[]; faceted: boolean; setMarks: (patch: StatMarks, label?: string) => void }) {
  const toggle = (r: TableRow, on: boolean) => {
    const next = cleanTableRows(on ? [...rows, r] : rows.filter((x) => x !== r));
    setMarks({ axisTable: next.length ? next : undefined }, "set the group table");
  };
  return (
    <>
      <span style={{ fontSize: 11 }}>table</span>
      {TABLE_ROWS.map((r) => (
        <Checkbox key={r} checked={rows.includes(r)} disabled={faceted} onChange={(on) => toggle(r, on)} ariaLabel={`table ${TABLE_LABEL[r]}`} title={faceted ? "A facet grid draws no group table" : TITLES[r]}>
          {r === "n" ? "N" : TABLE_LABEL[r]}
        </Checkbox>
      ))}
    </>
  );
}
