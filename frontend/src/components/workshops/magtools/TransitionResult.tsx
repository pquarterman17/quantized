// The Transition tab's readout: per temperature sweep, what was found (value ± error, or why not).

import type { TransitionBranch, TransitionResponse } from "../../../lib/api/magneticTransition";
import { fmtNum } from "../../../lib/format";
import { rowSentence, tcText } from "./transitionData";

function Branch({ b }: { b: TransitionBranch }) {
  return (
    <div style={{ marginTop: 10 }} data-transition-branch={b.label}>
      <div className="qzk-ds-meta"><strong>{b.label[0]!.toUpperCase() + b.label.slice(1)}</strong>: {fmtNum(b.t_min)} to {fmtNum(b.t_max)} K, {b.n_points} distinct temperatures ({b.n_rows} rows).
        {b.window_k > 0 && <>{" "}Smoothing window ± {fmtNum(b.window_k)} K{b.window_auto ? " (chosen from the noise)" : ""}, point spacing {fmtNum(b.spacing_k)} K,
        {" "}noise {fmtNum(100 * b.noise_relative)} % of the curve's range.</>}</div>
      {b.results.map((r) => (
        <div key={r.method} className="qzk-ds-meta" role="status"
          style={{ marginTop: 4, color: r.ok ? "var(--text)" : "var(--warn, #c90)" }} data-transition-row={r.method}>
          {rowSentence(r)}
          {r.chosen_automatically && <span style={{ color: "var(--text-faint)" }}> Method chosen for this curve: {b.suggestion_reason}</span>}
          {r.ok && (r.notes ?? []).map((n) => <span key={n} style={{ color: "var(--text-faint)" }}> {n}</span>)}
        </div>
      ))}
    </div>
  );
}

export default function TransitionResult({ res }: { res: TransitionResponse }) {
  return (
    <div style={{ marginTop: 10 }}>
      {res.branches.length === 0 && <div className="qzk-ds-meta" style={{ color: "var(--warn, #c90)" }}>No temperature sweep could be analysed.</div>}
      {res.branches.map((b) => <Branch key={b.label} b={b} />)}
      {res.hysteresis.map((h) => (
        <div key={h.method} className="qzk-ds-meta" style={{ marginTop: 8 }} data-transition-hysteresis={h.method}>
          Hysteresis, {h.label.toLowerCase()}: {h.branches[0]} minus {h.branches[1]} = {tcText(h.delta, h.err)}
          {h.significant ? ": the two sweeps differ by more than twice the error." : ": the two sweeps agree within twice the error."}
        </div>
      ))}
      {res.notes.map((n) => <div key={n} className="qzk-ds-meta" style={{ marginTop: 6, color: "var(--text-faint)" }}>{n}</div>)}
    </div>
  );
}
