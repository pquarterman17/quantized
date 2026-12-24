// Curve Fit workshop — optional bumps engine section (GOTO #10). Isolated
// sub-component: CurveFitPanel only mounts <BumpsSection modelName={...}/>,
// keeping the collision surface with parallel workshop edits to two lines.
// "Parity (MATLAB)" is the default engine and renders nothing extra — the
// workshop's main Fit button stays the parity path. Uncertainties are
// labeled by kind (Hessian vs posterior) per the GOTO #10 decision.

import { DataTable } from "../../primitives/DataTable";
import { NumberField } from "../../primitives/NumberField";
import { Button, Select } from "../../primitives";
import { OutOfDateNote, WorkbenchProgress } from "../workbench/WorkbenchParts";
import { fmtNum as fmt } from "../../../lib/format";
import DreamConvergence from "./DreamConvergence";
import { useBumpsFit, type EngineChoice } from "./useBumpsFit";

/** Parse a sampling-control field to a positive int (blank/garbage -> keep the
 *  prior value by returning NaN, which the setter ignores). */
function posInt(v: string): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : Number.NaN;
}

const ENGINE_OPTIONS: { value: EngineChoice; label: string }[] = [
  { value: "parity", label: "Parity (default)" },
  { value: "amoeba", label: "bumps — amoeba (Nelder-Mead)" },
  { value: "lm", label: "bumps — Levenberg-Marquardt" },
  { value: "de", label: "bumps — differential evolution" },
  { value: "dream", label: "bumps — DREAM (posterior)" },
];

export default function BumpsSection({ modelName }: { modelName: string }) {
  const { hasDataset, engine, setEngine, dream, setDream, result, stale, busy, progress, error, run, cancel } =
    useBumpsFit(modelName);

  const setDreamField = (k: "samples" | "burn" | "pop") => (v: string) => {
    const n = posInt(v);
    if (Number.isFinite(n)) setDream({ [k]: n });
  };

  const kindLabel =
    result?.uncertainty_kind === "posterior"
      ? "posterior (DREAM 68% interval)"
      : "Hessian estimate";

  const paramRows = (result?.popt ?? []).map((p, i) => [
    result?.paramNames[i] ?? `p${i + 1}`,
    fmt(p),
    fmt(result?.uncertainties[i]),
  ]);

  return (
    <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border-soft)" }}>
      <label className="qzk-field-lbl">Engine</label>
      <Select aria-label="Engine"
        options={ENGINE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
        value={engine}
        // A running job keeps its engine (setEngine refuses), so say so here
        // rather than let the choice silently snap back.
        disabled={busy}
        onChange={(e) => setEngine(e.target.value as EngineChoice)}
      />

      {engine !== "parity" && (
        <>
          <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center" }}>
            <Button
              variant="primary"
              size="sm"
              disabled={!hasDataset || busy} disabledReason={!hasDataset ? "Select a dataset first." : busy && "Still working; wait for it to finish."}
              onClick={() => void run(modelName)}
            >
              {busy ? "Fitting…" : engine === "dream" ? "Sample posterior" : "Fit (bumps)"}
            </Button>
            {busy && engine === "dream" && (
              <Button size="sm" onClick={() => void cancel()}>
                Cancel
              </Button>
            )}
          </div>

          {engine === "dream" && (
            <div style={{ display: "flex", gap: 10, marginTop: 8, alignItems: "center" }}>
              <label className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>
                samples{" "}
                <NumberField
                  value={dream.samples}
                  onChange={setDreamField("samples")}
                  disabled={busy}
                  width={72}
                />
              </label>
              <label className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>
                burn{" "}
                <NumberField
                  value={dream.burn}
                  onChange={setDreamField("burn")}
                  disabled={busy}
                  width={56}
                />
              </label>
              <label className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>
                pop{" "}
                <NumberField
                  value={dream.pop}
                  onChange={setDreamField("pop")}
                  disabled={busy}
                  width={48}
                />
              </label>
            </div>
          )}

          {busy && engine === "dream" && (
            <WorkbenchProgress label="DREAM progress" progress={{ fraction: progress, message: "sampling posterior" }} />
          )}

          {error && (
            <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>
              {error}
            </div>
          )}

          {result && !busy && stale && (
            <OutOfDateNote block>the model, data or sampling settings changed since this fit. Fit again.</OutOfDateNote>
          )}

          {result && !busy && !stale && (
            <div style={{ marginTop: 12 }}>
              <DataTable
                columns={["param", "value", `± ${result.uncertainty_kind}`]}
                rows={paramRows}
              />
              <DataTable
                columns={["stat", "value"]}
                rows={[
                  ["χ²red", fmt(result.chisq)],
                  ["engine", result.engine],
                ]}
              />
              <div className="qzk-ds-meta" style={{ marginTop: 6, color: "var(--text-faint)" }}>
                Uncertainties: {kindLabel}
              </div>
              <DreamConvergence posterior={result.posterior} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
