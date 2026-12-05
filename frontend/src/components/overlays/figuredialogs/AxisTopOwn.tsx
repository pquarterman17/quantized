// Axis popup, X, Top axis: the switch that lets curves be drawn against a linear top axis (`AxisFormat.top.own`, lib/topXCurves.ts).
import type { AxisDraft } from "../../../lib/axisDialogModel";

export default function AxisTopOwn({ draft, set }: { draft: AxisDraft; set: <K extends keyof AxisDraft>(k: K, v: AxisDraft[K]) => void }) {
  const zero = draft.topFactor.trim() !== "" && Number(draft.topFactor) === 0;
  return (
    <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "130px 1fr", alignItems: "center", gap: 8 }} title={zero ? "Give the top axis a factor other than 0 first" : "Curves set to 'Top X axis' in their popup read their X on this axis: top = factor · x + shift"}>
      <span>Curves</span>
      <span><input type="checkbox" aria-label="Top axis takes curves" checked={draft.topOwn} onChange={(e) => set("topOwn", e.target.checked)} /> Curves can use it</span>
    </label>
  );
}
