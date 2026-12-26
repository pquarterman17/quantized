// "Transition": Tc, T_N or the superconducting Tc from an M(T) or chi(T) curve, with an error,
// marked on the plot and sent to the Library as a table. Methods are the field's own (see
// calc/transition_methods.py); the tab suggests one from the curve's shape and says why.

import { Button, Select } from "../../primitives";
import { NumberField } from "../../primitives/NumberField";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import AddToReportButton from "../windowreport/AddToReportButton";
import TransitionBatch from "./TransitionBatch";
import TransitionResult from "./TransitionResult";
import { useTransition, type MethodChoice } from "./useTransition";
import Icon from "../../primitives/Icon";
import { ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

const OPTIONS: { value: MethodChoice; label: string }[] = [
  { value: "auto", label: "Suggested for this curve" },
  { value: "steepest", label: "Steepest slope (extreme of dM/dT)" },
  { value: "chi_peak", label: "Peak of the susceptibility" },
  { value: "fisher", label: "Peak of d(χT)/dT (Fisher)" },
  { value: "two_tangent", label: "Onset (two tangents)" },
  { value: "sc_step", label: "Superconducting step" },
];

const HELP: Record<MethodChoice, string> = {
  auto: "The tab looks at the shape of the curve and picks the method, then says why.",
  steepest: "Ferromagnet Curie temperature: where M falls fastest. For a superconductor it is the midpoint of the step.",
  chi_peak: "Antiferromagnet Néel temperature: the maximum of the susceptibility.",
  fisher: "Antiferromagnet Néel temperature from the maximum of d(χT)/dT, a little below the susceptibility maximum.",
  two_tangent: "Onset: the tangent at the steepest point meets the straight line fitted above the transition.",
  sc_step: "Superconductor: onset, 50 % midpoint and 10–90 % width, against the normal-state line above and the shielding plateau below.",
};

export default function TransitionPane() {
  const t = useTransition();
  const label = t.active?.data.labels[t.yKey] ?? "the moment";
  return (
    <div style={{ marginTop: 12 }}>
      <ReopenBanner tool="mag-transition" />
      <div className="qzk-helptext" style={{ color: "var(--text-faint)", marginBottom: 10 }}>
        Finds the transition temperature of {label} against temperature, with an error.
      </div>
      <label className="qzk-field-lbl" htmlFor="tc-method">Method</label>
      <Select id="tc-method" options={OPTIONS} value={t.choice} onChange={(e) => t.setChoice(e.target.value as MethodChoice)} />
      <div className="qzk-helptext" style={{ marginTop: 6, color: "var(--text-faint)" }}>{HELP[t.choice]}</div>
      <label className="qzk-field-lbl" style={{ display: "block", marginTop: 10 }}>
        <input type="checkbox" checked={t.compare} onChange={(e) => t.setCompare(e.target.checked)} />
        {" "}Report every method side by side
      </label>
      <label className="qzk-field-lbl" style={{ display: "block", marginTop: 6 }}>
        <input type="checkbox" checked={t.autoWindow} onChange={(e) => t.setAutoWindow(e.target.checked)} />
        {" "}Choose the smoothing window from the noise and the point spacing
      </label>
      {!t.autoWindow && (
        <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "8px 10px", alignItems: "center", marginTop: 8 }}>
          <label className="qzk-field-lbl" htmlFor="tc-window">Smoothing window ±</label>
          <NumberField id="tc-window" value={t.window} width={100} min={0} unit="K" onChange={(v) => t.setWindow(Number(v))} />
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        <Button variant="primary" size="sm" disabled={t.busy || t.problem !== null} disabledReason={t.problem ?? (t.busy && "Still working; wait for it to finish.")} onClick={() => void t.run()}>
          {t.busy ? "Working…" : <span>Find the transition <Icon d={ARROW_RIGHT} /></span>}
        </Button>
      </div>
      {t.problem && <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--warn, #c90)" }}>{t.problem}</div>}
      {t.stale && <OutOfDateNote block>the data, plot or settings changed after this run. Run it again.</OutOfDateNote>}
      {t.error && <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--danger)" }}>{t.error}</div>}
      {t.res && !t.stale && (
        <>
          <TransitionResult res={t.res} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
            <Button size="sm" onClick={t.markOnPlot} title="Draws a line, a label and an error band at each sweep's temperature">Mark on the graph</Button>
            <Button size="sm" onClick={() => t.commit("table")}><span>Create table worksheet <Icon d={ARROW_RIGHT} /></span></Button>
            <Button size="sm" onClick={() => t.commit("curves")}><span>Create dM/dT worksheet <Icon d={ARROW_RIGHT} /></span></Button>
            <AddToReportButton build={() => t.reportSource?.() ?? null} />
          </div>
        </>
      )}
      {t.status && <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--text-faint)" }}>{t.status}</div>}
      <TransitionBatch active={t.active} yKey={t.yKey} method={t.choice} compare={t.compare} window={t.autoWindow ? null : t.window} />
    </div>
  );
}
