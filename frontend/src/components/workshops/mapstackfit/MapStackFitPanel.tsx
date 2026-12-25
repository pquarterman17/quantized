// Map stack fit — view. Fit one model to the curve each pixel traces through a
// stack of maps (a series at different temperatures, times, fields...). The
// result is one new map per parameter, plus its standard error, the reduced
// chi-square and a converged flag, all linked to the maps of the stack.
// Thin — the logic is in useMapStackFit.

import ToolWindow from "../../overlays/ToolWindow";
import ModelCombobox from "../modelpicker/ModelCombobox";
import { Button } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { CUSTOM_GROUP, groupFitModels } from "../../../lib/fitModelCatalog";
import { useAnalysisExtras } from "../../../store/analysisExtras";
import { LayerRows, ParamRows } from "./StackFields";
import WeightRows from "./WeightRows";
import { useMapStackFit } from "./useMapStackFit";
import { EQUATION_MODEL } from "./useStackEquation";
import { SAVED_PREFIX, savedOptions } from "./stackSavedModels";

const gap = { marginTop: 8 } as const;

export default function MapStackFitPanel() {
  const hide = useAnalysisExtras((s) => s.hide);
  const m = useMapStackFit();
  const shapes = new Set(m.maps.filter((d) => m.selected.includes(d.id)).map((d) => d.shape));
  return (
    <ToolWindow id="map-stack-fit" title="Map stack fit" width={380} onClose={() => hide("map-stack-fit")}>
      {m.maps.length < 3 ? (
        <div className="qzk-helptext">A stack needs at least 3 maps on the same grid; load them, then open this tool again.</div>
      ) : (
        <>
          <LayerRows m={m} />
          {shapes.size > 1 && <div className="qzk-ds-meta" role="alert" style={{ ...gap, color: "var(--danger)" }}>The ticked maps have different grid sizes; the fit will refuse them.</div>}
          <label className="qzk-field-lbl" style={gap}>Variable name</label>
          <NumberField aria-label="Variable name" numeric={false} width={120} placeholder="e.g. T (K)" value={m.form.xLabel} onChange={(v) => m.setForm({ xLabel: v })} />
          <label className="qzk-field-lbl" style={gap}>Model</label>
          <ModelCombobox
            label="Model"
            groups={[...groupFitModels(m.models), { group: CUSTOM_GROUP, options: [{ value: EQUATION_MODEL, label: "Custom: your own equation…" }, ...savedOptions(m.savedModels)] }]}
            value={m.form.model === EQUATION_MODEL && m.savedName !== null ? SAVED_PREFIX + m.savedName : m.form.model}
            onChange={m.setModel}
          />
          {m.form.model === EQUATION_MODEL && (
            <>
              <label className="qzk-field-lbl" style={gap}>Equation in x</label>
              <NumberField aria-label="Equation" numeric={false} width={300} placeholder="e.g. a*exp(-x/tau)+c" value={m.form.equation} onChange={(v) => m.setForm({ equation: v })} />
              <div className="qzk-helptext" style={{ marginTop: 4, color: "var(--text-faint)" }}>x is the variable of each map; every other name is a fitted parameter.</div>
              {m.equationError && <div className="qzk-ds-meta" role="alert" style={{ ...gap, color: "var(--danger)" }}>{m.equationError}</div>}
            </>
          )}
          {m.model && <ParamRows m={m} model={m.model} />}
          <WeightRows m={m} />
          <div style={gap}>
            <Checkbox checked={m.form.keepUnconverged} onChange={(v) => m.setForm({ keepUnconverged: v })}>Keep fits that did not converge (flagged 0)</Checkbox>
          </div>
          <Button variant="primary" size="sm" disabled={m.busy || !m.model} disabledReason={m.busy ? "Still working; wait for it to finish." : !m.model && "Choose a fit model."} onClick={() => void m.run()} style={{ marginTop: 12, width: "100%" }}>
            {m.busy ? `Fitting… ${Math.round(m.progress * 100)}%` : "Fit every pixel → new maps"}
          </Button>
          {m.busy && (
            <>
              <div className="qzk-ds-meta" style={gap}>{m.message}</div>
              <Button size="sm" onClick={m.cancel} style={{ marginTop: 6, width: "100%" }}>Cancel</Button>
            </>
          )}
          {m.error && <div className="qzk-ds-meta" role="alert" style={{ ...gap, color: "var(--danger)" }}>{m.error}</div>}
          {m.summary.length > 0 && !m.error && (
            <div className="qzk-ds-meta" aria-label="Result" style={gap}>
              {m.summary.map((l) => <div key={l}>{l}</div>)}
            </div>
          )}
        </>
      )}
    </ToolWindow>
  );
}
