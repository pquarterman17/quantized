// The category labels' angle (plan item 53, S23): 0, 45 and 90 degrees from the list, or any angle from -90 to 90 typed (counter-clockwise;
// a negative angle turns the labels the other way). One `setMarks` patch per change; the screen and the export draw the same angle.
import BufferedNumberField from "../primitives/BufferedNumberField";
import { Select } from "../primitives";
import type { StatMarks } from "../../lib/plotviewSanitize";

const PRESETS = [0, 45, 90, -45, -90];

export default function StatLabelAngle({ angle, setMarks }: { angle: number; setMarks: (patch: StatMarks, label?: string) => void }) {
  const set = (labelRotation: number) => setMarks({ labelRotation }, "rotate category labels");
  const options = (PRESETS.includes(angle) ? PRESETS : [...PRESETS, angle]).map((v) => ({ value: String(v), label: `${v}°` }));
  return (
    <>
      <Select aria-label="label rotation" options={options} value={String(angle)} onChange={(e) => set(Number(e.target.value))} />
      <BufferedNumberField
        aria-label="label angle" title="Any angle from -90 to 90 degrees, counter-clockwise" width={52} unit="°" value={angle} min={-90} max={90} required
        onValue={(v) => v !== undefined && set(v)}
      />
    </>
  );
}
