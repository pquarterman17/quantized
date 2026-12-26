// Curve Fit — Global fit results: shared values once, each series' own values,
// per-series goodness of fit with a "Show" that puts that series' curve on its
// plot, and "→ Report" into the Library. Fed by useGlobalFit.

import { Button } from "../../primitives";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { fmtNum as fmt } from "../../../lib/format";
import { smearingSentence } from "../../../lib/fitResolution";
import FitConvergenceWarning from "./FitConvergenceWarning";
import FitPeakRangeNote from "./FitPeakRangeNote";
import { globalFitTable } from "../../../lib/fitTableLayer";
import FitTableControls from "./FitTableControls";
import { resultRows } from "./globalFitData";
import type { GlobalFitState } from "./useGlobalFit";
import Icon from "../../primitives/Icon";
import { DOT } from "../../../lib/glyphPaths";

export default function GlobalFitResults({ s }: { s: GlobalFitState }) {
  if (!s.result) return null;
  const { fit, members } = s.result;
  const rows = resultRows(fit, members);

  return (
    <div style={{ marginTop: 10 }}>
      {s.stale && <OutOfDateNote block>the series, shared parameters, start / bound table, weighting or data changed after this fit. Fit again to plot, report or export it.</OutOfDateNote>}
      <FitConvergenceWarning result={{ exitFlag: fit.exitFlag, warnings: fit.warnings }} />
      <FitPeakRangeNote result={fit} />
      {fit.smearing?.map((how, i) => {
        const line = smearingSentence(how, fit.smearedBy?.[i]);
        return line ? <div key={i} className="qzk-ds-meta" role="status" style={{ marginTop: 4 }}>{`${members[i]?.label ?? `Series ${i + 1}`}: ${line}`}</div> : null;
      })}
      <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 6 }}>
        <table className="qz-table" aria-label="Global fit parameters">
          <thead>
            <tr>
              <th>param</th>
              <th>series</th>
              <th>value</th>
              <th>± err</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} style={r.dataset === "shared" ? { fontWeight: 600 } : undefined}>
                <td>{r.param}</td>
                <td>{r.dataset}</td>
                <td>{fmt(r.value)}</td>
                <td>{fmt(r.error)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <table className="qz-table" aria-label="Global fit per series" style={{ marginTop: 8 }}>
        <thead>
          <tr>
            <th>series</th>
            {fit.datasetModels && <th>model</th>}
            <th>R²</th>
            <th title="Unweighted root-mean-square residual, in the units of y">RMSE (divided by N, y units)</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {members.map((m, i) => (
            <tr key={`${m.datasetId}:${m.yKey}`}>
              <td>{m.label}</td>
              {fit.datasetModels && <td>{fit.datasetModels[i]}</td>}
              <td>{fmt(fit.R2[i])}</td>
              <td>{fmt(fit.RMSE[i])}</td>
              <td>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={s.stale}
                  aria-pressed={s.shownIndex === i}
                  aria-label={`Show ${m.label} fit`}
                  title="Draw this series' fitted curve on its plot"
                  onClick={() => s.show(i)}
                >
                  {s.shownIndex === i ? <span><Icon d={DOT} solid /> Shown</span> : "Show"}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="qzk-ds-meta" style={{ marginTop: 4, color: "var(--text-faint)" }}>
        reduced χ² {fmt(fit.chiSqRed)} · {fit.nFree} free parameters · {fit.nTotal} points
      </div>
      <div className="qzk-ds-meta" style={{ color: "var(--text-faint)" }} data-testid="global-result-weighting">{s.result.weighting}</div>
      {fit.AIC !== undefined && (
        <div className="qzk-ds-meta" style={{ color: "var(--text-faint)" }} title="Joint fit over every series (calc.fit_metrics)">
          joint fit: χ² {fmt(fit.chiSqTotal)} · AIC {fmt(fit.AIC)} · BIC {fmt(fit.BIC)}
        </div>
      )}
      {!s.stale && <FitTableControls
        sourceKey={`global:${members.map((m) => `${m.datasetId}:${m.yKey}`).join(",")}`}
        stats={["r2", "chiSqRed", "chiSq", "n"]}
        build={(want) => globalFitTable({
          paramNames: fit.paramNames,
          sharedIdx: fit.shared.filter((g) => g.datasets.length === members.length).map((g) => g.paramIdx),
          chiSqRed: fit.chiSqRed,
          nTotal: fit.nTotal,
          members: members.map((m, i) => ({ label: m.label, params: fit.params[i] ?? [], errors: fit.errors[i] ?? [], R2: fit.R2[i], chiSq: fit.chiSq?.[i] })),
        }, want)}
      />}
      <div style={{ marginTop: 8 }}>
        <Button size="sm" disabled={s.reporting || s.stale} title={s.stale ? "Fit again: the inputs changed after this fit." : undefined} onClick={() => void s.toReport()}>
          {s.reporting ? "Adding…" : "Add to report"}
        </Button>
      </div>
    </div>
  );
}
