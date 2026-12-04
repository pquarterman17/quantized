// "Recalculate" choice of Set Column Values on a data column: keep the formula (and when it runs) or write values once.

import { COL_FORMULA_MODES, type ColFormulaMode } from "../../../lib/columnFormulas";
import { Select } from "../../primitives";

export type KeepChoice = ColFormulaMode | "values";

/** The last choice made in this session (one value, not saved): a column that keeps no formula starts there; the first time, at "values". */
let lastChoice: KeepChoice = "values";
export const initialKeep = (own: ColFormulaMode | undefined): KeepChoice => own ?? lastChoice;
export const rememberKeep = (v: KeepChoice): void => {
  lastChoice = v;
};

const OPTIONS = [...COL_FORMULA_MODES.map((m) => ({ value: m.value, label: `Keep the formula, recalculate: ${m.label.toLowerCase()}` })), { value: "values", label: "Write values once (no formula)" }];

export default function KeepFormulaRow({ value, onChange, locked }: { value: KeepChoice; onChange: (v: KeepChoice) => void; locked?: string | null }) {
  return (
    <div className="qz-ws-row">
      <span className="k">Recalculate</span>
      <Select aria-label="Recalculate" value={value} options={OPTIONS} disabled={!!locked} title={locked ?? undefined} onChange={(e) => onChange(e.target.value as KeepChoice)} />
    </div>
  );
}
