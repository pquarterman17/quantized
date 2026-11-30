// The Stat Stage toolbar's Pareto controls: the category column (the "group by" pick), whether
// the bars count the rows or sum a value column, and the Count / Percent / Cum % table.

import type { ReactNode } from "react";

import { Select } from "../primitives";
import { Checkbox } from "../primitives/Checkbox";
import { SegmentedControl } from "../primitives/SegmentedControl";
import type { StatStageState } from "./useStatStageTypes";

const BARS = [{ value: "count", label: "Count" }, { value: "sum", label: "Sum of" }];

function Picker({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
      {label}
      {children}
    </label>
  );
}

export default function StatParetoControls({ st }: { st: StatStageState }) {
  if (st.mode !== "pareto") return null;
  const d = st.dist2;
  const cats = st.categoricalCols.map((c) => ({ value: String(c.index), label: c.label }));
  return (
    <>
      <Picker label="category">
        <Select
          options={[{ value: "none", label: "(pick one)" }, ...cats]}
          value={st.groupCol == null ? "none" : String(st.groupCol)}
          onChange={(e) => st.setGroupCol(e.target.value === "none" ? null : Number(e.target.value))}
        />
      </Picker>
      <Picker label="bars">
        <SegmentedControl options={BARS} value={d.paretoSum ? "sum" : "count"} onChange={(v) => st.setDist2({ paretoSum: v === "sum" })} />
      </Picker>
      {d.paretoSum && (
        <Picker label="value">
          <Select
            options={st.columns.map((c) => ({ value: String(c.index), label: c.label }))}
            value={String(st.valueCol)}
            onChange={(e) => st.setValueCol(Number(e.target.value))}
          />
        </Picker>
      )}
      <Checkbox checked={d.paretoTable} onChange={(v) => st.setDist2({ paretoTable: v })} title="Count, percent and cumulative percent of each category under the axis">
        table
      </Checkbox>
    </>
  );
}
