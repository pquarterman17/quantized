// Reflectivity fit — results view: the objective (labelled for what it is —
// only dR weighting yields a χ²), whether the optimiser stopped and — separately —
// whether the model describes the data (reflFitStatus.ts), evaluation count,
// warnings and the fitted parameters (value ± standard error, "—" where the
// backend reports none, and a flag for a parameter that ended on a bound).

import type { ReflFitResult } from "../../../lib/api/reflectivity";
import FitMultistart from "./FitMultistart";
import { FitStrategyNote } from "./FitStrategyOption";
import { formatNum, objectiveSummary } from "./reflFitModel";
import { fitStatus, TONE_COLOUR } from "./reflFitStatus";

const MONO = { fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums" } as const;
const COLS = "96px 1fr 1fr 104px";

function limitTitle(p: { at_bound: boolean; not_determined?: boolean }): string | undefined {
  if (p.not_determined) {
    return "the data do not determine this parameter (its error would exceed its allowed range): no error is shown, and the other errors were computed with it held at its fitted value";
  }
  return p.at_bound ? "ended on a bound — widen it or fix the parameter" : undefined;
}

/** What the table reads — a live result or a saved one (which has no curves). */
type FitSummary = Omit<ReflFitResult, "curves" | "sld_profiles">;

export default function FitResults({ result }: { result: FitSummary }) {
  const obj = objectiveSummary(result);
  const status = fitStatus(result);
  const shown = result.parameters.filter((p) => p.vary || p.tie);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }} aria-label="fit results">
      <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "2px 12px" }} className="qzk-ds-meta">
        <span>{obj.label}</span>
        <span style={MONO} data-testid="refl-fit-objective">{formatNum(obj.value)}</span>
        <span>fit quality</span>
        <span style={{ color: TONE_COLOUR[status.quality.tone] }} data-testid="refl-fit-quality" data-status={result.verdict?.status ?? "unassessed"}>
          {status.quality.text}
        </span>
        <span>optimiser</span>
        <span style={{ color: TONE_COLOUR[status.optimiser.tone] }} data-testid="refl-fit-status">{status.optimiser.text}</span>
        <span>evaluations</span>
        <span style={MONO}>{result.n_evaluations}</span>
        <span>points / free</span>
        <span style={MONO}>
          {result.n_points} / {result.n_free}
        </span>
      </div>

      {status.advice && !result.multistart && (
        <div className="qzk-ds-meta qzk-msg" role="note" data-testid="refl-fit-advice" style={{ color: "var(--warn)" }}>
          {status.advice} Turn on “Try several starting points” above Run fit.
        </div>
      )}
      {result.strategy && <FitStrategyNote strategy={result.strategy} />}
      {result.multistart && <FitMultistart multistart={result.multistart} weighted={result.weighting === "dr"} />}

      {result.warnings.length > 0 && (
        <ul className="qzk-ds-meta qzk-msg" role="note" style={{ margin: 0, paddingLeft: 16, color: "var(--warn)" }}>
          {result.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}

      {shown.length > 0 && (
        <div role="table" aria-label="fitted parameters">
          <div role="row" className="qzk-ds-meta" style={{ display: "grid", gridTemplateColumns: COLS, gap: 4 }}>
            <span role="columnheader">parameter</span>
            <span role="columnheader">value</span>
            <span role="columnheader">± stderr</span>
            <span role="columnheader">limit</span>
          </div>
          {shown.map((p) => (
            <div key={p.name} role="row" style={{ display: "grid", gridTemplateColumns: COLS, gap: 4, fontSize: "var(--font-size-sm)" }}>
              <span role="rowheader" style={{ ...MONO, color: "var(--text-dim)", minWidth: 0, overflowWrap: "anywhere" }}>
                {p.name}
                {p.tie ? ` = ${p.tie}` : ""}
              </span>
              <span role="cell" style={MONO}>{formatNum(p.value)}</span>
              <span role="cell" style={MONO}>{p.stderr == null ? "—" : `± ${formatNum(p.stderr)}`}</span>
              <span role="cell" title={limitTitle(p)} style={{ color: "var(--warn)" }}>
                {p.not_determined ? "not determined" : p.at_bound ? "at bound" : ""}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
