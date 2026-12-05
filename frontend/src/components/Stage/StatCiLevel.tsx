// The confidence of the CI error bar (plan item 53, S53): 95 % unless typed. One `setMarks` patch per change; the screen, the bar
// chart's whiskers, the box / strip / violin summary marker and the export's footnote all read the same level.
import BufferedNumberField from "../primitives/BufferedNumberField";
import type { StatMarks } from "../../lib/plotviewSanitize";

export default function StatCiLevel({ level, live, setMarks }: { level: number; live: boolean; setMarks: (patch: StatMarks, label?: string) => void }) {
  return (
    <BufferedNumberField
      aria-label="CI level"
      title={live ? "Confidence of the interval, above 50 and below 100 percent" : 'The confidence level applies to the "95% CI" error bars'}
      width={52}
      unit="%"
      value={level}
      min={50.1}
      max={99.99}
      required
      disabled={!live}
      onValue={(v) => v !== undefined && setMarks({ ciLevel: v === 95 ? undefined : v }, "set CI level")}
    />
  );
}
