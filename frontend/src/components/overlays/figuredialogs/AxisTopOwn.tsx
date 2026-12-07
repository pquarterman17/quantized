// Axis popup, X, Top axis: the switches of the second X axis -- curves drawn against a linear top axis (`AxisFormat.top.own`, lib/topXCurves.ts) and
// a log top axis (`top.log`, ticks at decades, lib/axisTopLog.ts).
import type { AxisDraft } from "../../../lib/axisDialogModel";

export default function AxisTopOwn({ draft, set }: { draft: AxisDraft; set: <K extends keyof AxisDraft>(k: K, v: AxisDraft[K]) => void }) {
  const zero = draft.topFactor.trim() !== "" && Number(draft.topFactor) === 0;
  const grid = { display: "grid", gridTemplateColumns: "130px 1fr", alignItems: "center", gap: 8 } as const;
  return (
    <>
      {draft.topKind === "linear" && (
        <label className="qzk-field-lbl" style={grid} title={zero ? "Give the top axis a factor other than 0 first" : "Curves set to 'Top X axis' in their popup read their X on this axis: top = factor · x + shift"}>
          <span>Curves</span>
          <span><input type="checkbox" aria-label="Top axis takes curves" checked={draft.topOwn} onChange={(e) => set("topOwn", e.target.checked)} /> Curves can use it</span>
        </label>
      )}
      <label className="qzk-field-lbl" style={grid} title="Ticks at 1, 2, 5 times a power of ten instead of evenly spaced numbers; the top values must stay above 0">
        <span>Scale</span>
        <span><input type="checkbox" aria-label="Top axis log ticks" checked={draft.topLog} onChange={(e) => set("topLog", e.target.checked)} /> Log (decade ticks)</span>
      </label>
    </>
  );
}
