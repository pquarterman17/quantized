// The Stat Stage toolbar's Pareto controls: the category column (the "group by" pick), whether
// the bars count the rows or sum a value column, and the Count / Percent / Cum % table.

import { useMemo, type ReactNode } from "react";

import { withTextGroupChannels } from "../../lib/groupableColumns";
import { paretoValueRefusal } from "../../lib/statPareto";
import { useActiveDataset } from "../../store/useApp";

import { Select } from "../primitives";
import { paretoCutoffRefusal } from "../../lib/statOptionRules";
import StatOptionField from "./StatOptionField";
import StatParetoColors from "./StatParetoColors";
import StatParetoLayout from "./StatParetoLayout";
import { TitleField } from "./StatDist2ExtraControls";
import { Checkbox } from "../primitives/Checkbox";
import { SegmentedControl } from "../primitives/SegmentedControl";
import type { StatStageState } from "./useStatStageTypes";

const DEFAULT_CUTOFF = 80; // Origin's reference level (read off its Pareto picture, not stored in the file)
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
  const active = useActiveDataset();
  const data = useMemo(() => (active ? withTextGroupChannels(active).data : null), [active]);
  if (st.mode !== "pareto") return null;
  const d = st.dist2;
  const e = d.extra;
  // Sum of: numeric columns only (`paretoValueRefusal`, the draw's own predicate, keeps a text column out).
  const numeric = st.columns.filter((c) => !data || paretoValueRefusal(data, c.index, c.label) === null);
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
            options={[...(numeric.some((c) => c.index === st.valueCol) ? [] : [{ value: "none", label: "(pick one)" }]), ...numeric.map((c) => ({ value: String(c.index), label: c.label }))]}
            value={numeric.some((c) => c.index === st.valueCol) ? String(st.valueCol) : "none"}
            onChange={(e) => e.target.value !== "none" && st.setValueCol(Number(e.target.value))}
          />
        </Picker>
      )}
      <Checkbox checked={d.paretoTable} onChange={(v) => st.setDist2({ paretoTable: v })} title="Count, percent and cumulative percent of each category under the axis">
        table
      </Checkbox>
      <Checkbox
        checked={e.paretoCutoff !== undefined}
        onChange={(v) => st.setDist2Extra({ paretoCutoff: v ? DEFAULT_CUTOFF : undefined })}
        title="Dashed reference lines from the right axis to the cumulative line, then down to the category axis"
      >
        reference
      </Checkbox>
      {e.paretoCutoff !== undefined && (
        <Picker label="at %">
          <StatOptionField
            value={e.paretoCutoff} required width={48} label="reference percent" refusal={paretoCutoffRefusal}
            onValue={(p) => p !== undefined && st.setDist2Extra({ paretoCutoff: p })}
          />
        </Picker>
      )}
      <Picker label="right title">
        <TitleField label="right axis title" value={e.paretoRightTitle ?? ""} onCommit={(paretoRightTitle) => st.setDist2Extra({ paretoRightTitle })} />
      </Picker>
      <StatParetoLayout st={st} />
      <StatParetoColors st={st} />
    </>
  );
}
