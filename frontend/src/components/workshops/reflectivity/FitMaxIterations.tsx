// Reflectivity fit — "Max. iterations": the optimiser's function-evaluation budget. A fit that
// ran out of it says "did not converge"; raising this lets it keep going from where it stopped
// searching (a new run starts from the parameter values in the table, as always).

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { DEFAULT_MAX_NFEV, MAX_NFEV } from "./reflFitModel";

export default function FitMaxIterations({ value, onValue, disabled }: { value: number; onValue: (n: number) => void; disabled: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
      <label className="qzk-field-lbl" style={{ margin: 0 }} htmlFor="refl-fit-max-iterations">Max. iterations</label>
      <BufferedNumberField
        id="refl-fit-max-iterations"
        value={value}
        min={1}
        max={MAX_NFEV}
        width={64}
        disabled={disabled}
        title={`How many times the optimiser may evaluate the model (default ${DEFAULT_MAX_NFEV}). Raise it when a fit stops with "did not converge".`}
        onValue={(v) => onValue(Math.min(MAX_NFEV, Math.max(1, Math.round(v ?? DEFAULT_MAX_NFEV))))}
      />
    </div>
  );
}
