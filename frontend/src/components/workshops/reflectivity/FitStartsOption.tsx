// Reflectivity fit — the "Try several starting points" option (off by default).
// A single fit is a local search and can end in a wrong minimum; this runs the
// fit from your start plus seeded starts inside the parameter bounds and
// reports the best, how many starts reached it, and any other solution the data
// cannot tell apart from it (calc/refl_multistart.py).

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { Checkbox } from "../../primitives/Checkbox";

export const DEFAULT_STARTS = 8;
export const MAX_STARTS = 24;

export default function FitStartsOption({ starts, onStarts, disabled }: { starts: number; onStarts: (n: number) => void; disabled: boolean }) {
  const on = starts > 1;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
      <Checkbox
        checked={on}
        disabled={disabled}
        onChange={(c) => onStarts(c ? DEFAULT_STARTS : 1)}
        title="Runs the fit from your start plus seeded starts inside the parameter bounds, then reports the best fit and any other solution the data allow."
      >
        Try several starting points
      </Checkbox>
      {on && (
        <BufferedNumberField
          aria-label="number of starting points"
          value={starts}
          min={2}
          max={MAX_STARTS}
          width={56}
          disabled={disabled}
          title="Starting points to try, including yours; more takes longer."
          onValue={(v) => onStarts(Math.min(MAX_STARTS, Math.max(2, Math.round(v ?? DEFAULT_STARTS))))}
        />
      )}
    </div>
  );
}
