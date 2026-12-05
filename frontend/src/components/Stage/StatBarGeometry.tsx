// The bars' width and gap on a statistics bar chart (plan item 53, S58): "width" is the percent of a category's slot its bars take together,
// "gap" the percent of each bar's part left empty between neighbours. One `setMarks` patch per change; screen, double-click hit test and export
// read the same two numbers (`lib/barGeometry`). Typing the default clears the key, so an untouched chart saves nothing.
import BufferedNumberField from "../primitives/BufferedNumberField";
import { DEFAULT_BAR_GAP, DEFAULT_BAR_WIDTH } from "../../lib/barGeometry";
import type { StatMarks } from "../../lib/plotviewSanitize";

export default function StatBarGeometry({ width, gap, setMarks }: { width: number; gap: number; setMarks: (patch: StatMarks, label?: string) => void }) {
  return (
    <>
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
        bar width
        <BufferedNumberField
          aria-label="bar width" title="Percent of a category's slot its bars take together, 10 to 100" width={52} unit="%" value={width} min={10} max={100} required
          onValue={(v) => v !== undefined && setMarks({ barWidth: v === DEFAULT_BAR_WIDTH ? undefined : v }, "set bar width")}
        />
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
        gap
        <BufferedNumberField
          aria-label="bar gap" title="Percent of each bar's part left empty between neighbouring bars, 0 to 90" width={52} unit="%" value={gap} min={0} max={90} required
          onValue={(v) => v !== undefined && setMarks({ barGap: v === DEFAULT_BAR_GAP ? undefined : v }, "set bar gap")}
        />
      </label>
    </>
  );
}
