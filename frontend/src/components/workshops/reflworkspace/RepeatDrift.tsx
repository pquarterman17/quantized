// Model pane: the two numbers of a repeat group's drift, under the group's bar once Drift is on. The thickness drift is
// shown in percent (the model holds a fraction), the roughness drift in Å; each has the usual free/fixed dot.

import BufferedNumberField from "../../primitives/BufferedNumberField";
import FitToggle from "./FitToggle";
import type { RepeatEdits } from "./repeatEdits";
import type { WsRepeat } from "./reflWsTypes";

export default function RepeatDrift({ group, edits }: { group: WsRepeat; edits: RepeatEdits }) {
  const drift = group.drift;
  if (!drift?.on) return null;
  const cells = [
    { which: "thickness" as const, label: "Thickness drift", unit: "%", scale: 100, tip: "How much thicker the last period is than the first, as a share of the average period" },
    { which: "roughness" as const, label: "Roughness drift", unit: "Å", scale: 1, tip: "How much rougher the last period's interfaces are than the first period's" },
  ];
  return (
    <span className="qzk-ws-rbar-drift" role="group" aria-label="Drift of the repeats">
      {cells.map((c) => {
        const p = drift[c.which];
        return (
          <label key={c.which} className="qzk-ws-rbar-top" title={c.tip}>
            {c.label}
            <BufferedNumberField
              className="qzk-ws-num"
              aria-label={`${c.label} (${c.unit})`}
              value={Number((p.value * c.scale).toPrecision(12))}
              required
              width={56}
              onValue={(v) => v !== undefined && edits.driftValue(group.id, c.which, v / c.scale)}
            />
            <span className="qzk-ds-meta">{c.unit}</span>
            <FitToggle label={`${c.label}`} vary={p.vary} onToggle={() => edits.driftVary(group.id, c.which, !p.vary)} />
          </label>
        );
      })}
    </span>
  );
}
