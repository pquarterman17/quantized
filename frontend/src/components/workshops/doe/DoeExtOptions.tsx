// Blocking (2-level factorials) and D-optimal options of the DOE form
// (GAP_AUDIT_9 J16 leftovers). Choices are provisional, owner to confirm: the
// standard block generators maximise the lowest order of any confounded
// effect; D-optimal grids are 2 levels (3 for the quadratic model).

import { Select } from "../../primitives";
import { NumberField } from "../../primitives/NumberField";
import { BLOCK_OPTIONS, METHOD_OPTIONS, MODEL_OPTIONS } from "./doeOptions";
import type { DoeState } from "./useDoe";

const hint = { color: "var(--text-faint)" } as const;

export function BlockingOptions({ d }: { d: DoeState }) {
  const { setup: s, update } = d;
  return (
    <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
      <div>
        <label className="qzk-field-lbl" htmlFor="doe-blocks">Blocking</label>
        <Select id="doe-blocks" aria-label="Blocks" options={BLOCK_OPTIONS} value={s.blocks} onChange={(e) => update({ blocks: e.target.value })} />
      </div>
      {s.blocks !== "1" && (
        <div style={{ flex: 1, minWidth: 180 }}>
          <label className="qzk-field-lbl" htmlFor="doe-block-gens">Block generators (blank = standard)</label>
          <input id="doe-block-gens" aria-label="Block generators" className="qz-input" placeholder="e.g. ABC, BCD" value={s.blockGens}
            onChange={(e) => update({ blockGens: e.target.value })} />
        </div>
      )}
      {s.blocks !== "1" && (
        <div className="qzk-ds-meta" style={{ ...hint, flexBasis: "100%" }}>
          Generators and their products are confounded with blocks, so they cannot be estimated; Analyze design fits Block as a fixed effect.
        </div>
      )}
    </div>
  );
}

export function OptimalOptions({ d }: { d: DoeState }) {
  const { setup: s, update } = d;
  return (
    <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
      <div>
        <label className="qzk-field-lbl" htmlFor="doe-opt-model">Model</label>
        <Select id="doe-opt-model" aria-label="Model" options={[...MODEL_OPTIONS]} value={s.optModel} onChange={(e) => update({ optModel: e.target.value as typeof s.optModel })} />
      </div>
      <div>
        <label className="qzk-field-lbl" htmlFor="doe-opt-runs">Runs</label>
        <NumberField id="doe-opt-runs" aria-label="Number of runs" value={s.nRuns} width={56} onChange={(v) => update({ nRuns: v })} />
      </div>
      <div>
        <label className="qzk-field-lbl" htmlFor="doe-opt-method">Method</label>
        <Select id="doe-opt-method" aria-label="Method" options={[...METHOD_OPTIONS]} value={s.method} onChange={(e) => update({ method: e.target.value as typeof s.method })} />
      </div>
      <div>
        <label className="qzk-field-lbl" htmlFor="doe-opt-grid">Levels per factor</label>
        <NumberField id="doe-opt-grid" aria-label="Levels per factor" value={s.gridLevels} width={56} placeholder={s.optModel === "quadratic" ? "3" : "2"}
          onChange={(v) => update({ gridLevels: v })} />
      </div>
      <div>
        <label className="qzk-field-lbl" htmlFor="doe-opt-seed">Seed</label>
        <NumberField id="doe-opt-seed" aria-label="Seed" value={s.optSeed} width={72} onChange={(v) => update({ optSeed: v })} />
      </div>
      <div className="qzk-ds-meta" style={{ ...hint, flexBasis: "100%" }}>
        Picks runs maximizing det(X'X) and reports D-efficiency; give a factor comma-separated levels (e.g. air, N2, Ar) to make it categorical.
      </div>
    </div>
  );
}
