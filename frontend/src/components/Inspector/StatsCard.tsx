// Inspector card: descriptive statistics of the active dataset's first channel,
// fetched from /api/stats/descriptive whenever the active dataset (or its
// corrected data) changes. Read-only — belongs inline, not in a floating window.

import { useEffect, useState } from "react";

import { statsDescriptive } from "../../lib/api/statsDescriptive";
import { fmtDispStat } from "../../lib/locale";
import { measuredAnalysisData } from "../../lib/measuredCut";
import { useFormatEpoch } from "../../lib/useFormatEpoch";
import type { CalcResult, Dataset } from "../../lib/types";
import { MetaRow } from "../primitives/MetaRow";
import Card from "../primitives/Card";

const ROWS: [string, string][] = [
  ["Mean", "mean"],
  ["Std", "std"],
  ["Min", "min"],
  ["Max", "max"],
  ["Median", "median"],
  ["N", "N"],
];

export default function StatsCard({ active }: { active: Dataset | null }) {
  useFormatEpoch(); // re-render when the Numbers prefs change
  const [stats, setStats] = useState<CalcResult | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setStats(null);
    setError(false);
    if (!active) return;
    // Finite values only: a NaN gap serializes as JSON null, which the route
    // rejects (422) — the calc drops NaN anyway, so N counts finite values.
    // The rows an analysis reads: excluded and filtered rows out, a SIMS element's filled cells blank.
    statsDescriptive((measuredAnalysisData(active)?.values ?? []).map((row) => row[0]).filter(Number.isFinite))
      .then((s) => {
        if (!cancelled) setStats(s);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);

  const channel = active?.data.labels[0] ?? "—";

  return (
    <Card title="Channel statistics" defaultOpen={false}>
      {!active && <MetaRow label="—" value="no dataset" />}
      {active && error && <MetaRow label="—" value="unavailable offline" />}
      {active && !error && (
        <>
          <div className="qzk-helptext" style={{ color: "var(--text-faint)", marginBottom: 4 }}>
            Summary of the first channel's measured values, without the rows left out.
          </div>
          <MetaRow label="Channel" value={channel} title={channel} />
          {ROWS.map(([label, key]) => (
            <MetaRow key={key} label={label} value={stats ? fmtDispStat(key, stats[key]) : "…"} />
          ))}
        </>
      )}
    </Card>
  );
}
