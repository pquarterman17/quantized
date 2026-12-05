// "brackets" for a two-tier category axis (plan item 53, S24): each outer level of a "then by" axis under a bracket spanning its
// boxes, instead of thin separators. One `setMarks` patch per change; the screen and the export draw the same brackets.
import { Checkbox } from "../primitives/Checkbox";
import type { StatMarks } from "../../lib/plotviewSanitize";

export default function StatGroupBrackets({ on, setMarks }: { on: boolean; setMarks: (patch: StatMarks, label?: string) => void }) {
  return (
    <Checkbox
      checked={on}
      onChange={(v) => setMarks({ tierBrackets: v }, "group brackets under the axis")}
      title="Draw each group of the first factor under a bracket spanning its boxes, instead of separators between groups"
    >
      group brackets
    </Checkbox>
  );
}
