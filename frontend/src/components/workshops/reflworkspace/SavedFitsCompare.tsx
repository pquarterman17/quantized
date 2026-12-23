// Reflectometry workspace: "Compare" under Saved fits. Tick two or more saved fits of the same data and see them ranked, the
// simplest supported first, in the same words as "Do I need this layer?". A fit of other data, Q range or weighting is greyed with
// the reason on hover. The sentences come from the server.

import { useState } from "react";

import type { RankResult } from "../../../lib/api/reflectivityLayercheck";
import { useApp } from "../../../store/useApp";
import { formatNum } from "../reflectivity/reflFitModel";
import type { ReflFitHistory } from "../reflectivity/useReflFitHistory";
import { incomparable, ordered, rankRecords } from "./reflWsRank";
import "./reflWsCheck.css";

const WORD = { best: "Best supported", indistinguishable: "As good as the best", worse: "Worse", cannot_tell: "Cannot tell" } as const;
const COLOUR = { best: "var(--series-3, var(--accent))", indistinguishable: "var(--series-1, var(--accent))", worse: "var(--text-dim)", cannot_tell: "var(--text-dim)" } as const;

export default function SavedFitsCompare({ history }: { history: ReflFitHistory }) {
  const datasets = useApp((s) => s.datasets);
  const resolve = useApp((s) => s.resolveDataset);
  const [open, setOpen] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RankResult | null>(null);
  const records = history.records;
  if (records.length < 2) return null;
  const chosen = ticked.map((id) => records.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r);
  const go = async (thorough: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setResult(await rankRecords(chosen, datasets, resolve, thorough));
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="qzk-wck qzk-wck-cmp" data-testid="ws-compare">
      <button type="button" className="qzk-wck-btn" aria-expanded={open} data-tip="Compare" data-tip-desc="Ranks saved fits of the same data, the simplest one the data support first." onClick={() => setOpen(!open)}>
        Compare fits {open ? "▴" : "▾"}
      </button>
      {open && (
        <>
          <ul className="qzk-wck-list" aria-label="Fits to compare">
            {records.map((r) => {
              const why = incomparable(r, chosen);
              return (
                <li key={r.id} data-tip={why ? "Not comparable" : undefined} data-tip-desc={why ?? undefined}>
                  <label className={why ? "qzk-wck-off" : undefined}>
                    <input type="checkbox" disabled={why !== null} checked={ticked.includes(r.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, r.id] : ticked.filter((x) => x !== r.id))} aria-label={`Compare fit #${r.seq}`} />
                    #{r.seq} · {r.result.objective.label} {formatNum(r.result.objective.value)} · {r.result.n_free ?? ""} free
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="qzk-wck-line">
            <button type="button" className="qzk-wck-btn" disabled={chosen.length < 2 || busy} data-tip="Compare" data-tip-desc="Tick two or more fits." onClick={() => void go(false)}>
              {busy ? "Working…" : "Compare"}
            </button>
            {result && (
              <button type="button" className="qzk-wck-btn" disabled={busy} data-tip="Compare thoroughly" data-tip-desc="Also weighs each model over all the values it could take. Ten to thirty seconds." onClick={() => void go(true)}>
                Compare thoroughly
              </button>
            )}
          </div>
          {error && <div className="qzk-wck-msg" role="alert">{error}</div>}
          {result && (
            <table className="qzk-wck-table qzk-wck-rank" aria-label="Ranking">
              <thead>
                <tr>
                  <th scope="col">Fit</th>
                  <th scope="col">Free values</th>
                  <th scope="col">Reduced chi-squared</th>
                  <th scope="col">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {ordered(result).map((x) => (
                  <tr key={x.name} style={{ ["--qzk-state" as string]: COLOUR[x.state] }}>
                    <th scope="row">{x.name}</th>
                    <td>{x.n_free}</td>
                    <td>{formatNum(x.reduced)}</td>
                    <td className="qzk-wck-word">{WORD[x.state]}{x.strength ? ` (${x.strength})` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {result && result.warnings.length > 0 && <div className="qzk-wck-warn" data-tip="Notes" data-tip-desc={result.warnings.join(" ")} tabIndex={0}>{result.warnings.length === 1 ? "1 note" : `${result.warnings.length} notes`}</div>}
        </>
      )}
    </div>
  );
}
