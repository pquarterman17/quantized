// "Follow panel" of the Axis popup opened on one panel of an imported page (docs/panels_own_contract.md, step 3): this axis takes the range of
// another panel, straight (one to one) or `factor * source + offset`, like Origin's layer link (Plot Details > Link Axes Scales: Straight
// (1 to 1), or Custom). While it follows, the From and To fields are off, with the reason and a button to go to the panel it follows.

import { linkRefusal, type LinkDraft } from "../../../lib/panelLinkEdit";
import type { PanelCtx } from "../../../lib/panelScope";
import { openFigureDialog } from "../../../store/figureDialogs";
import { Button } from "../../primitives/ButtonSelect";

interface Props {
  ctx: PanelCtx;
  axis: "x" | "y";
  draft: LinkDraft;
  onChange: (d: LinkDraft) => void;
}

export default function PanelLinkRow({ ctx, axis, draft, onChange }: Props) {
  const name = axis.toUpperCase();
  const i = draft.to ? ctx.all.findIndex((p) => p.key === draft.to) : -1;
  const run = axis === "x" ? ctx.run.length : 1;
  const choices = ctx.all.map((p, k) => ({ k, key: p.key, why: linkRefusal(ctx, axis, k) })).filter((c) => c.k !== ctx.index && !(axis === "x" && ctx.run.some((r) => r.index === c.k)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "130px 1fr", alignItems: "center", gap: 8 }}>
        <span>Follow panel</span>
        <select className="qz-select" aria-label={`${name} axis follows panel`} value={draft.to} onChange={(e) => onChange({ ...draft, to: e.target.value })}>
          <option value="">(none: its own range)</option>
          {choices.map((c) => (
            <option key={c.key} value={c.key} disabled={!!c.why} title={c.why ?? undefined}>{`Panel ${c.k + 1}${c.why ? ` (${c.why})` : ""}`}</option>
          ))}
        </select>
      </label>
      {draft.to && (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <label className="qzk-field-lbl" style={{ display: "flex", gap: 4, alignItems: "center" }}>×
              <input className="qz-input qz-num" style={{ width: 70 }} aria-label={`${name} axis link factor`} value={draft.factor} placeholder="1" title="This range = factor × the followed range + offset (blank: straight, one to one)" onChange={(e) => onChange({ ...draft, factor: e.target.value })} />
            </label>
            <label className="qzk-field-lbl" style={{ display: "flex", gap: 4, alignItems: "center" }}>+
              <input className="qz-input qz-num" style={{ width: 70 }} aria-label={`${name} axis link offset`} value={draft.offset} placeholder="0" onChange={(e) => onChange({ ...draft, offset: e.target.value })} />
            </label>
            {i >= 0 && <Button type="button" variant="ghost" onClick={() => openFigureDialog({ kind: "axis", axis, scope: { panel: draft.to } })}>{`Go to panel ${i + 1}`}</Button>}
          </div>
          <div className="qzk-helptext" role="note">{`The ${name} range follows panel ${i + 1}${run > 1 ? `, on all ${run} panels that share this axis` : ""}: From and To are set by the link.`}</div>
        </>
      )}
    </div>
  );
}
