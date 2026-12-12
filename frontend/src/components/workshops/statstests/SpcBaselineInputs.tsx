// Statistical tests workshop — X-bar Phase I / Phase II controls (gap audit 3.2 item 2): pick the
// baseline subgroups, compute their limits, FREEZE them (method, estimator, constants, source dataset
// and row scope, revision), then apply the frozen set to later data without recomputing it.

import type { ReactNode } from "react";

import { freezeLimits, SPC_BASELINE_MODES, type SpcBaseline } from "../../../lib/statsTestsSpcBaseline";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import { Button, Select } from "../../primitives";
import type { StatsTestsState } from "./useStatsTests";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ flex: "1 1 110px", minWidth: 0 }}>
      <label className="qzk-field-lbl">{label}</label>
      {children}
    </div>
  );
}

export default function SpcBaselineInputs({ t }: { t: StatsTestsState }) {
  const p = t.params.spc;
  const b = p.baseline;
  const set = (patch: Partial<SpcBaseline>) => t.setParams({ spc: { ...p, baseline: { ...b, ...patch } } });
  const shown = t.output?.spc?.kind === "chart" ? t.output.spc.result : null;
  const canFreeze = b.mode === "rows" && shown?.limits_mode === "baseline" && shown.limit_set != null && t.active != null && !t.stale;
  const freeze = () => {
    if (canFreeze && shown?.limit_set && t.active) {
      t.setParams({ spc: { ...p, baseline: freezeLimits(b, shown.limit_set, { id: t.active.id, name: t.active.name }) } });
    }
  };
  const f = b.frozen;
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
        <Field label="Baseline (Phase I / II)">
          <Select aria-label="Baseline" options={SPC_BASELINE_MODES.map((m) => ({ value: m.id, label: m.label }))} value={b.mode}
            onChange={(e) => set({ mode: e.target.value as SpcBaseline["mode"] })} />
        </Field>
        {b.mode === "rows" && (
          <>
            <Field label="Baseline from subgroup">
              <BufferedNumberField aria-label="Baseline from subgroup" value={b.from} width={80} onValue={(v) => v != null && set({ from: Math.round(v) })} />
            </Field>
            <Field label="Baseline to subgroup">
              <BufferedNumberField aria-label="Baseline to subgroup" value={b.to} width={80} onValue={(v) => v != null && set({ to: Math.round(v) })} />
            </Field>
            <Button size="sm" disabled={!canFreeze} onClick={freeze}
              title={canFreeze ? "Store these limits; later runs can apply them without recomputing." : "Run the chart on the baseline first, then freeze its limits."}>
              Freeze limits
            </Button>
          </>
        )}
        {f && (
          <Button size="sm" onClick={() => set({ mode: "off", frozen: null })} title="Forget the frozen limit set.">Clear frozen limits</Button>
        )}
      </div>
      {f && (
        <div className="qzk-helptext" role="note" style={{ marginTop: 6, color: "var(--text-faint)" }}>
          Frozen limit set r{f.revision}: {f.chart}, center {f.center}, sigma-hat {f.sigma_hat}, from {f.source.dataset_name ?? "?"} ({f.source.row_scope ?? "?"}).
          {b.mode === "frozen" ? " Applied to every point as Phase II; nothing is recomputed." : " Switch the baseline to Phase II to apply it."}
        </div>
      )}
    </div>
  );
}
