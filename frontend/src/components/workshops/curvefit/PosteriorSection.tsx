// Curve Fit results — "Posterior sample": MCMC over the fitted parameters, with
// intervals, a trace per parameter, their correlations, and the corner plot.

import { useMemo, useState } from "react";

import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { exportCornerFigure } from "../../../lib/api/figures";
import type { CalcResult, Dataset } from "../../../lib/types";
import type { FittedData } from "../../../store/curveFitSession";
import { commitBatchTable } from "../../../store/commitBatchTable";
import { toast } from "../../../store/toasts";
import { Button, Select } from "../../primitives";
import { DataTable } from "../../primitives/DataTable";
import { NumberField } from "../../primitives/NumberField";
import { xyPayload } from "../seriesshared/xyPayload";
import SmallUPlot from "../SmallUPlot";
import { OutOfDateNote, WorkbenchMessage, WorkbenchProgress } from "../workbench/WorkbenchParts";
import { posteriorRequest, posteriorStruct } from "./posterior";
import { usePosterior } from "./usePosterior";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../../lib/glyphPaths";

const show = (v: number | null | undefined, digits = 5) => (v == null ? "—" : String(Number(v.toPrecision(digits))));

interface Props {
  active: Dataset;
  model: string;
  result: CalcResult;
  fitData: FittedData;
  stale: boolean;
}

export default function PosteriorSection({ active, model, result, fitData, stale }: Props) {
  const [open, setOpen] = useState(false);
  const [steps, setSteps] = useState("10000");
  const [burnIn, setBurnIn] = useState("1000");
  const [trace, setTrace] = useState(0);
  const req = useMemo(
    () => posteriorRequest(model, result, fitData, active.fitSpec, { steps: Number(steps), burnIn: Number(burnIn) }),
    [model, result, fitData, active.fitSpec, steps, burnIn],
  );
  const c = usePosterior("request" in req ? req.request : null);
  const run = c.run;
  const free = run ? run.paramNames.map((_, i) => i).filter((i) => run.free[i]) : [];
  const shown = free.includes(trace) ? trace : free[0] ?? 0;
  const plot = useMemo(
    () => run && xyPayload(run.samples.map((_, i) => i + 1), [{ label: run.paramNames[shown]!, values: run.samples.map((r) => r[shown]!) }], "draw (thinned)", "", ""),
    [run, shown],
  );
  const problem = stale ? "The fit is out of date: press Fit first." : "problem" in req ? req.problem : null;

  // Linked to the worksheet the fit ran on, so the draws go stale with it.
  const save = () => {
    if (!run) return;
    commitBatchTable({
      producer: { id: "posterior", label: "Posterior sample", version: 1 },
      sources: [{ id: active.id, computedOn: analysisDataFingerprint(active) }],
      settings: { model, steps: Number(steps), burnIn: Number(burnIn) },
      name: `Posterior ${model} (${active.name})`,
      data: posteriorStruct(run, { model, source: { id: active.id, name: active.name }, steps: Number(steps), burnIn: Number(burnIn) }),
    });
  };

  const corner = () => {
    if (!run) return;
    void exportCornerFigure({
      samples: run.samples.map((r) => free.map((i) => r[i]!)),
      param_names: free.map((i) => run.paramNames[i]!),
      truths: free.map((i) => run.params[i]!),
      filename: "posterior-corner",
    }).catch((e: unknown) => toast(`Corner plot failed: ${e instanceof Error ? e.message : "unknown error"}`, "danger"));
  };

  return (
    <div style={{ marginTop: 8 }}>
      <Button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} title="Sample the parameters' posterior distribution (MCMC)">
        {open ? <Icon d={CHEVRON_DOWN} /> : <Icon d={CHEVRON_RIGHT} />} Posterior sample (MCMC)
      </Button>
      {open && (
        <div style={{ marginTop: 6 }}>
          <form onSubmit={(e) => { e.preventDefault(); if (!problem) void c.start(); }} style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
            <label><span className="qzk-field-lbl">Steps</span><NumberField aria-label="Posterior steps" value={steps} width={80} onChange={setSteps} /></label>
            <label><span className="qzk-field-lbl">Burn-in</span><NumberField aria-label="Posterior burn-in" value={burnIn} width={72} onChange={setBurnIn} /></label>
            <Button type="submit" size="sm" variant="primary" disabled={c.busy || problem !== null} disabledReason={c.busy ? "Still working; wait for it to finish." : problem}>
              {c.busy ? "Sampling…" : "Sample posterior"}
            </Button>
          </form>
          {problem && <div className="qzk-helptext" style={{ marginTop: 4 }}>{problem}</div>}
          {c.busy && <WorkbenchProgress label="posterior sampling" progress={{ fraction: c.progress, message: "sampling" }} onStop={c.cancel} stopLabel="Cancel" />}
          <WorkbenchMessage error={c.error} />
          {run && (
            <div style={{ marginTop: 8 }}>
              {c.stale && <OutOfDateNote block>the fit or the sampling settings changed. Sample again.</OutOfDateNote>}
              <div className="qzk-ds-meta">
                Acceptance rate {run.accept_rate.toFixed(2)}; {run.diagnostic.n_steps} steps; noise σ {show(run.noise_sigma, 3)}.
              </div>
              <div className="qzk-ds-meta">The noise is held fixed, so with few points these intervals can be narrower than the fit table's limits.</div>
              {run.warnings.map((w) => <div key={w} role="alert" className="qzk-ds-meta" style={{ color: "var(--danger)" }}>{w}</div>)}
              <div role="region" aria-label="posterior intervals" className="qzk-nowrap-table qzk-dense-table" style={{ overflowX: "auto", marginTop: 4 }}>
                <DataTable
                  columns={["param", "median", "68 %", "95 %", "R-hat", "ESS"]}
                  rows={free.map((i) => [
                    run.paramNames[i]!, show(run.posterior_median[i]),
                    `${show(run.ci68Low[i])} to ${show(run.ci68High[i])}`,
                    `${show(run.ci95Low[i])} to ${show(run.ci95High[i])}`,
                    run.diagnostic.r_hat[i] == null ? "—" : run.diagnostic.r_hat[i]!.toFixed(2),
                    run.diagnostic.ess[i] == null ? "—" : String(Math.round(run.diagnostic.ess[i]!)),
                  ])}
                />
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 8 }}>
                <span className="qzk-field-lbl" style={{ margin: 0 }}>Trace of</span>
                <Select aria-label="Trace parameter" options={free.map((i) => ({ value: String(i), label: run.paramNames[i]! }))} value={String(shown)} onChange={(e) => setTrace(Number(e.target.value))} />
              </div>
              {plot && <SmallUPlot payload={plot} label={`trace of ${run.paramNames[shown]}`} height={130} compact />}
              {free.length > 1 && (
                <div role="region" aria-label="posterior correlations" className="qzk-nowrap-table qzk-dense-table" style={{ overflowX: "auto", marginTop: 6 }}>
                  <DataTable
                    columns={["correlation", ...free.map((i) => run.paramNames[i]!)]}
                    rows={free.map((i, a) => [run.paramNames[i]!, ...free.map((_, b) => (run.correlation[a]?.[b] == null ? "—" : run.correlation[a]![b]!.toFixed(2)))])}
                  />
                </div>
              )}
              <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                <Button size="sm" disabled={c.stale} onClick={save}>
                  Add samples to Library
                </Button>
                <Button size="sm" disabled={c.stale} title="Pairwise plot of the samples, as a PDF" onClick={corner}>Corner plot of samples…</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
