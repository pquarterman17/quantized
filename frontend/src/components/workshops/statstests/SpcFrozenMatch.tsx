// Statistical tests workshop — the frozen limits beside the current measurement (plan SC3), with the one step that is
// missing before they may be applied: confirm the same measurement, or convert the unit (lib/spcFrozenMatch has the rules).

import { useRef, useState } from "react";

import { convertUnits } from "../../../lib/api/reference";
import { conversionInput, convertedLimits, convertiblePair, matchFrozen, measurementOf, type SpcApplied } from "../../../lib/spcFrozenMatch";
import { spcGrouping } from "../../../lib/statsTestsSpc";
import { Button } from "../../primitives";
import type { StatsTestsState } from "./useStatsTests";

const DONE = { same: "Same measurement and unit.", confirmed: "Confirmed as the same measurement.", converted: "Converted to this unit; the frozen values are kept." };

export default function SpcFrozenMatch({ t }: { t: StatsTestsState }) {
  const latest = useRef(t);
  latest.current = t;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { frozen: set, applied } = t.params.spc.baseline;
  if (!set || !t.active) return null;
  const now = measurementOf(t.active.data, t.sel.x);
  const match = matchFrozen(set, applied, now);
  const apply = (next: SpcApplied) => {
    const cur = latest.current, spc = cur.params.spc;
    if (spc.baseline.frozen !== set) return; // the limits were cleared or frozen again meanwhile
    cur.setParams({ spc: { ...spc, baseline: { ...spc.baseline, applied: next } } });
  };
  const convert = async () => {
    const pair = set.measured && convertiblePair(set.measured.unit, now.unit);
    if (!pair) return;
    setBusy(true);
    setProblem(null);
    try {
      const converted = convertedLimits(set, (await convertUnits(conversionInput(set), pair.from, pair.to)).result);
      if (converted) apply({ name: now.name, unit: now.unit, converted });
      else setProblem("The limits could not be converted; compute a new baseline.");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "The limits could not be converted.");
    } finally {
      setBusy(false);
    }
  };
  const rows: [string, string, string][] = [
    ["Measurement", set.measured?.name ?? "not recorded", now.name],
    ["Unit", set.measured ? set.measured.unit || "none" : "not recorded", now.unit || "none"],
    ["Worksheet", set.source.dataset_name ?? "?", t.active.name],
    ["Subgroups", set.source.grouping ?? "not recorded", spcGrouping(t.active.data, t.sel, t.params.spc)],
  ];
  return (
    <div style={{ marginTop: 6 }}>
      <table className="qzk-ds-meta" aria-label="Frozen limits and current measurement">
        <thead><tr><th /><th align="left">Frozen limits</th><th align="left">This run</th></tr></thead>
        <tbody>
          {rows.map(([label, a, b]) => <tr key={label}><th align="left" style={{ paddingRight: 10 }}>{label}</th><td style={{ paddingRight: 10 }}>{a}</td><td>{b}</td></tr>)}
        </tbody>
      </table>
      <div className="qzk-helptext" role="status" style={{ color: "reason" in match || problem ? "var(--warn)" : "var(--text-faint)" }}>
        {problem ?? ("reason" in match ? match.reason : DONE[match.status])}
      </div>
      {match.status === "confirm" && (
        <Button size="sm" onClick={() => apply({ name: now.name, unit: now.unit })} title="Record that these limits belong to the current measurement.">Confirm same measurement</Button>
      )}
      {match.status === "convert" && (
        <Button size="sm" disabled={busy} onClick={() => void convert()} title="Apply the limits in the unit of this run and keep the frozen values.">Convert limits to {now.unit}</Button>
      )}
    </div>
  );
}
