// The Labels tab of the box, violin and strip look popups (plan item 53, S22): which row of the columns' labels names each box under the axis (Comments, Long
// name, Units, or a label row of the file) and a prefix before it. The rule is the plot's: `StatPicks.dist2Extra.labelRow` / `labelPrefix`,
// the fields an imported Origin page already sets, read live by the stage and the export.

import type { ReactNode } from "react";

import { isStatLabelRow, type StatLabelRow } from "../../../lib/statDist2Extra";
import type { StatLabelChoice } from "../../../lib/statLabelChoices";
import { Select } from "../../primitives";
import { rowStyle } from "./StatBoxFields";

const label = { margin: 0, minWidth: 140 } as const;
export const PREFIX_MAX = 40;

export interface LabelRule { row: StatLabelRow | ""; prefix: string }

export function LabelsTab({ rule, setRule, choices, why }: {
  rule: LabelRule; setRule: (r: LabelRule) => void; choices: readonly StatLabelChoice[];
  /** Why the rule cannot apply to this plot (a group-by pick names its boxes by level); empty when it can. */
  why: string | null;
}): ReactNode {
  const options = [{ value: "", label: "Column names" }, ...choices.map((c) => ({ value: c.value, label: c.filled ? c.label : `${c.label} (empty)` }))];
  return (
    <div style={{ marginTop: 8 }}>
      <div style={rowStyle} title={why ?? undefined}>
        <span className="qzk-field-lbl" style={label}>Label row under the axis</span>
        <Select
          aria-label="Label row under the axis" value={rule.row} disabled={!!why}
          onChange={(e) => setRule({ ...rule, row: isStatLabelRow(e.target.value) ? e.target.value : "" })} options={options}
        />
      </div>
      <div style={rowStyle} title={why ?? undefined}>
        <span className="qzk-field-lbl" style={label}>Prefix</span>
        <input
          className="qz-input" aria-label="Label prefix" value={rule.prefix} maxLength={PREFIX_MAX} disabled={!!why || !rule.row}
          title="Text put before each label" onChange={(e) => setRule({ ...rule, prefix: e.target.value })}
        />
      </div>
      <div className="qzk-ds-meta" style={{ marginTop: 8 }}>
        {why ?? "A column with no text in the row keeps the column names for all."}
      </div>
    </div>
  );
}
