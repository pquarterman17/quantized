// Error propagation — the value ± uncertainty, each input's share of it, and
// "Add to Library".

import { Button } from "../../primitives";
import { DataTable } from "../../primitives/DataTable";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { CORRELATED_WARNING, ignoresFitCorrelation } from "./errorProp";
import type { useErrorProp } from "./useErrorProp";

const show = (v: number | null | undefined, digits = 6) => (v == null ? "—" : String(Number(v.toPrecision(digits))));

export default function ErrorPropResult({ c }: { c: ReturnType<typeof useErrorProp> }) {
  if (!c.result) return null;
  const { form, res } = c.result;
  const unit = form.resultUnit ? ` ${form.resultUnit}` : "";
  return (
    <div style={{ marginTop: 10 }}>
      {c.stale && <OutOfDateNote block>the inputs changed after this run. Propagate again.</OutOfDateNote>}
      <div role="status" aria-label="Propagated result" style={{ fontVariantNumeric: "tabular-nums", userSelect: "text" }}>
        <b>{form.resultName || "result"}</b> = {show(res.value, 8)} ± {show(res.error, 3)}{unit}
        <span className="qzk-ds-meta"> ({show(res.rel_error * 100, 3)} %)</span>
      </div>
      {ignoresFitCorrelation(form) && <div role="alert" className="qzk-ds-meta" style={{ color: "var(--danger)" }}>{CORRELATED_WARNING}</div>}
      {res.ci && <div className="qzk-ds-meta">95 % interval {show(res.ci[0])} to {show(res.ci[1])}{unit} (10 000 Monte Carlo draws)</div>}
      <div role="region" aria-label="contributions" className="qzk-nowrap-table qzk-dense-table" style={{ overflowX: "auto", marginTop: 6 }}>
        <DataTable
          columns={["quantity", "∂ result / ∂ quantity", "share of variance"]}
          rows={form.rows.map((r, i) => [r.name, show(res.partials[i], 4), res.contributions[i] == null ? "—" : `${(100 * res.contributions[i]!).toFixed(1)} %`])}
        />
      </div>
      <Button size="sm" style={{ marginTop: 8 }} disabled={c.stale} title={c.stale ? "Propagate again: the inputs changed." : "A one-row worksheet holding the result and its inputs."} onClick={c.save}>
        Add to Library
      </Button>
    </div>
  );
}
