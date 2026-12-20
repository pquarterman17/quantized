// A worksheet that holds several approach/retract pairs (WSxM): say which pair is
// analysed, let the user pick, and run every pair at once.

import { useState } from "react";

import { csvBlob } from "../../../lib/csvCell";
import { saveBlob } from "../../../lib/download";
import { Button, Select } from "../../primitives";
import { DataTable } from "../../primitives/DataTable";
import { FORCE_SUMMARY_HEADERS } from "./forceTable";
import { analysePairs, cell, pairsCsv, pairStats, type PairRow } from "./forcePairRun";
import { forcePairs } from "./forceGuess";
import type { ForceState } from "./useForceCurve";

export default function ForcePairs({ g, loadPairs }: { g: ForceState; loadPairs: (cols: number[]) => Promise<{ z: number[]; cols: Map<number, number[]> }> }) {
  const pairs = forcePairs(g.columns);
  const [rows, setRows] = useState<PairRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (g.picks.layout !== "columns" || pairs.length < 2) return null;
  const current = pairs.findIndex((p) => p.defl === g.picks.defl);
  async function runAll(): Promise<void> {
    setBusy(true); setErr(null);
    try {
      const got = await loadPairs([...new Set(pairs.flatMap((p) => [p.defl, p.retract]))]);
      setRows(await analysePairs(pairs, got.z, got.cols, g.s));
    } catch (e) { setErr(e instanceof Error ? e.message : "failed"); } finally { setBusy(false); }
  }
  const st = rows ? pairStats(rows) : null;
  const shown = [0, 2, 5, 7, 9]; // adhesion, energy, contact point, sensitivity, slope
  return (
    <div style={{ marginTop: 10 }}>
      <div className="qzk-ds-meta">This worksheet holds {pairs.length} approach and retract pairs. Analysing: {current >= 0 ? `${pairs[current]!.label} (pair ${current + 1} of ${pairs.length})` : "a pair of your own choosing"}.</div>
      <div style={{ display: "flex", gap: 8, marginTop: 4, alignItems: "center", flexWrap: "wrap" }}>
        <Select aria-label="Pair" value={String(current)} options={pairs.map((p, i) => ({ value: String(i), label: `${i + 1}. ${p.label}` }))}
          onChange={(e) => { const p = pairs[Number(e.target.value)]!; g.setPicks({ defl: p.defl, retract: p.retract }); }} />
        <Button size="sm" disabled={busy} onClick={() => void runAll()}>{busy ? "Analysing\u2026" : "Analyse all pairs"}</Button>
        {rows && <Button size="sm" onClick={() => saveBlob(csvBlob(pairsCsv(rows)), "force-pairs.csv")}>Save pairs (CSV)</Button>}
      </div>
      {err && <div className="qzk-ds-meta" role="alert" style={{ color: "var(--warn)" }}>{err}</div>}
      {rows && st && (
        <div style={{ marginTop: 6 }}>
          <DataTable
            columns={["pair", ...shown.map((j) => FORCE_SUMMARY_HEADERS[j]!)]}
            rows={[...rows.map((r) => [r.label, ...shown.map((j) => cell(r.values[j] ?? null))]),
              ["mean", ...shown.map((j) => cell(st.mean[j] ?? null))],
              ["standard deviation", ...shown.map((j) => cell(st.sd[j] ?? null))]]}
          />
        </div>
      )}
    </div>
  );
}
