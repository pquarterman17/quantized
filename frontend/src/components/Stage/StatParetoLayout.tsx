// The Stat Stage Pareto's opt-in layout of Origin's older ParetoBin page (F-920): the sheet's category order,
// the cumulative line on the bar centres, and the top of the right axis. All off / blank = the plain Pareto.

import { paretoRightMaxRefusal } from "../../lib/statOptionRules";
import { Checkbox } from "../primitives/Checkbox";
import StatOptionField from "./StatOptionField";
import type { StatStageState } from "./useStatStageTypes";

export default function StatParetoLayout({ st }: { st: StatStageState }) {
  const e = st.dist2.extra;
  return (
    <>
      <Checkbox
        checked={e.paretoKeepOrder === true}
        onChange={(v) => st.setDist2Extra({ paretoKeepOrder: v ? true : undefined })}
        title="Keep the categories in the order they have in the sheet instead of sorting them by size"
      >
        sheet order
      </Checkbox>
      <Checkbox
        checked={e.paretoCentreLine === true}
        onChange={(v) => st.setDist2Extra({ paretoCentreLine: v ? true : undefined })}
        title="Draw the cumulative line on the bar centres, starting at the first bar, instead of on the bar edges from 0"
      >
        line on bars
      </Checkbox>
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }} title="Top of the right axis in percent, from 100 up to 1000; blank = 100">
        right top %
        <StatOptionField
          value={e.paretoRightMax} width={48} label="right axis top" placeholder="100" refusal={paretoRightMaxRefusal}
          onValue={(paretoRightMax) => st.setDist2Extra({ paretoRightMax })}
        />
      </label>
    </>
  );
}
