// Error propagation — quantities with uncertainties and an expression of them.
// Inputs are taken as independent. A draggable ToolWindow; state is
// ./useErrorProp, the pure rules ./errorProp.

import { useAnalysisExtras } from "../../../store/analysisExtras";
import ToolWindow from "../../overlays/ToolWindow";
import { Button, Select } from "../../primitives";
import { NumberField } from "../../primitives/NumberField";
import { WorkbenchMessage } from "../workbench/WorkbenchParts";
import ErrorPropResult from "./ErrorPropResult";
import { useErrorProp } from "./useErrorProp";
import Icon from "../../../lib/Icon";
import { MINUS, PLUS } from "../../../lib/glyphPaths";

const grid = { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr) minmax(0, 1.4fr) minmax(0, 0.8fr) auto", gap: 6, alignItems: "center", marginTop: 4 } as const;
const fill = { width: "100%", minWidth: 0 } as const;

export default function ErrorPropPanel() {
  const hide = useAnalysisExtras((s) => s.hide);
  const c = useErrorProp();
  const f = c.form;
  return (
    <ToolWindow id="error-propagation" title="Error propagation" width={440} onClose={() => hide("error-propagation")}>
      <form onSubmit={(e) => { e.preventDefault(); void c.start(); }}>
        <div className="qzk-ds-meta" style={{ ...grid, marginTop: 0 }} aria-hidden="true">
          <span>name</span><span>value</span><span>± uncertainty</span><span>unit</span><span />
        </div>
        {f.rows.map((r, i) => {
          const who = r.name || `quantity ${i + 1}`;
          return (
            <div key={r.key} style={grid}>
              <input className="qz-input" style={fill} aria-label={`Name of quantity ${i + 1}`} value={r.name} spellCheck={false} title={r.from ? `The fit's ${r.from}` : undefined} onChange={(e) => c.setRow(i, { name: e.target.value, from: undefined })} />
              <NumberField aria-label={`Value of ${who}`} value={r.value} width={92} onChange={(v) => c.setRow(i, { value: v, fit: undefined })} />
              <NumberField aria-label={`Uncertainty of ${who}`} value={r.error} width={92} placeholder="0" onChange={(v) => c.setRow(i, { error: v })} />
              <input className="qz-input" style={fill} aria-label={`Unit of ${who}`} value={r.unit} onChange={(e) => c.setRow(i, { unit: e.target.value })} />
              <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${who}`} title="Remove" onClick={() => c.removeRow(i)}><Icon d={MINUS} /></Button>
            </div>
          );
        })}
        {f.rows.some((r) => r.from) && (
          <div className="qzk-ds-meta" style={{ marginTop: 4 }}>{f.rows.filter((r) => r.from).map((r) => `${r.name} = ${r.from}`).join(", ")}</div>
        )}
        <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
          <Button type="button" size="sm" onClick={c.addRow}><span><Icon d={PLUS} label="Add" /> Quantity</span></Button>
          {c.fitModel && (
            <Button type="button" size="sm" title="Add the active worksheet's fitted parameters and their standard errors" onClick={c.useFit}>
              Use {c.fitModel} fit
            </Button>
          )}
        </div>
        <label style={{ display: "block", marginTop: 10 }}>
          <span className="qzk-field-lbl">Expression</span>
          <input className="qz-input" style={fill} value={f.expression} spellCheck={false} onChange={(e) => c.patch({ expression: e.target.value })} />
        </label>
        <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap" }}>
          <label style={{ flex: "1 1 80px", minWidth: 0 }}>
            <span className="qzk-field-lbl">Result name</span>
            <input className="qz-input" style={fill} value={f.resultName} onChange={(e) => c.patch({ resultName: e.target.value })} />
          </label>
          <label style={{ flex: "1 1 80px", minWidth: 0 }}>
            <span className="qzk-field-lbl">Result unit</span>
            <input className="qz-input" style={fill} value={f.resultUnit} onChange={(e) => c.patch({ resultUnit: e.target.value })} />
          </label>
          <label style={{ flex: "1 1 150px", minWidth: 0 }}>
            <span className="qzk-field-lbl">Method</span>
            <Select aria-label="Method" options={[{ value: "linear", label: "First order (Taylor)" }, { value: "montecarlo", label: "Monte Carlo" }]} value={f.method} onChange={(e) => c.patch({ method: e.target.value === "montecarlo" ? "montecarlo" : "linear" })} />
          </label>
        </div>
        <div className="qzk-helptext" style={{ marginTop: 6 }}>Independent inputs; units are labels only.</div>
        <Button type="submit" variant="primary" size="sm" disabled={c.busy || c.problem !== null} disabledReason={c.busy ? "Still working; wait for it to finish." : c.problem} style={{ marginTop: 8, width: "100%" }}>
          {c.busy ? "Computing…" : "Propagate"}
        </Button>
      </form>
      {c.problem && <div className="qzk-helptext" style={{ marginTop: 4 }}>{c.problem}</div>}
      <WorkbenchMessage error={c.error} />
      <ErrorPropResult c={c} />
    </ToolWindow>
  );
}
