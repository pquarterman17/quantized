// Reflectivity fit — the two "where do I start" options, both off by default
// (calc/refl_strategy.py). A local fit cannot hop between fringe minima: a film
// thickness a few percent off ends in a wrong minimum. "Start the thickness from
// the fringes" reads it off the data; "Global search" tries the whole bound box.

import { Checkbox } from "../../primitives/Checkbox";
import type { ReflStrategy } from "../../../lib/api/reflectivity";

export type StrategyChoice = "none" | "fringes" | "global";

/** The request fields a choice adds (nothing when off, so a plain fit sends what it always did). */
export function strategyFields(c: StrategyChoice): { seed_from_fringes?: true; global_search?: true } {
  return c === "fringes" ? { seed_from_fringes: true } : c === "global" ? { global_search: true } : {};
}

export default function FitStrategyOption({ value, onValue, disabled }: { value: StrategyChoice; onValue: (c: StrategyChoice) => void; disabled: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
      <Checkbox
        checked={value === "fringes"}
        disabled={disabled}
        onChange={(c) => onValue(c ? "fringes" : "none")}
        title="Reads the stack thickness from the fringes in your data, starts the largest free thickness there and one or two fringe periods either side, and keeps the best fit. Your own start is always tried too."
      >
        Start the thickness from the fringes
      </Checkbox>
      <Checkbox
        checked={value === "global"}
        disabled={disabled}
        onChange={(c) => onValue(c ? "global" : "none")}
        title="Differential evolution over the whole range of every free parameter, then a normal fit. The same answer every run. Takes up to 90 seconds."
      >
        Global search (slower, up to 90 s)
      </Checkbox>
    </div>
  );
}

export function FitStrategyNote({ strategy }: { strategy: ReflStrategy }) {
  return (
    <div data-testid="refl-fit-strategy" className="qzk-ds-meta" role="note">
      {strategy.message}
    </div>
  );
}
