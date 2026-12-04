// The Legend popup's rows tab: one line per curve, matched by the curve's own key. "Show row" leaves the row out of the box without
// hiding the curve; the text is the curve's legend name (empty = its own); the arrows set the legend's own order; "Reset to curves"
// puts every row back in drawing order, listed, with the curve's own text.
import { useApp } from "../../../../store/useApp";
import { Checkbox } from "../../../primitives/Checkbox";
import type { DraftRow, LegendDraft } from "./legendDraft";
import type { SetLegend } from "./LegendBoxTab";

export default function LegendRowsTab({ draft, set, own, natural, off, extra = false }: {
  /** A legend after the first: a tick puts a curve in this legend; there is no reset. */
  extra?: boolean;
  draft: LegendDraft;
  set: SetLegend;
  /** The curve's own legend text ("label (unit)"). */
  own: (channel: number) => string;
  /** The rows as the curves are drawn (a reset). */
  natural: readonly number[];
  off: string | null;
}) {
  const hidden = useApp((s) => s.hiddenChannels);
  const patch = (i: number, p: Partial<DraftRow>) => set("rows", draft.rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const move = (i: number, dir: -1 | 1) => {
    const rows = [...draft.rows];
    [rows[i], rows[i + dir]] = [rows[i + dir]!, rows[i]!];
    set("rows", rows);
  };
  const reset = () => set("rows", natural.map((channel) => ({ channel, text: "", listed: true })));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <ul aria-label="Legend entries" style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 260, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
        {draft.rows.length === 0 && <li className="qzk-ds-meta">No curves plotted.</li>}
        {draft.rows.map((r, i) => (
          <li key={r.channel} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Checkbox checked={r.listed} disabled={!!off} ariaLabel={`Show row for ${own(r.channel)}`} onChange={(listed) => patch(i, { listed })} />
            <input
              type="text"
              className="qz-input"
              style={{ flex: 1, minWidth: 0 }}
              aria-label={`Legend entry for ${own(r.channel)}`}
              placeholder={own(r.channel)}
              value={r.text}
              onChange={(e) => patch(i, { text: e.target.value })}
            />
            {hidden.includes(r.channel) && <span className="qzk-helptext">curve hidden</span>}
            <button type="button" className="qz-icon-btn" aria-label={`Move ${own(r.channel)} up`} disabled={!!off || i === 0} onClick={() => move(i, -1)}>▲</button>
            <button type="button" className="qz-icon-btn" aria-label={`Move ${own(r.channel)} down`} disabled={!!off || i === draft.rows.length - 1} onClick={() => move(i, 1)}>▼</button>
          </li>
        ))}
      </ul>
      <div className="qzk-helptext">{off ? `${off} Entry texts still name its series.` : extra ? "Tick the curves this legend lists and order them with the arrows. A curve you untick that no other legend lists goes back to the first legend." : "Untick a row to leave it out of the legend; its curve stays drawn. Overlay, linked-curve and fit rows are renamed in the legend itself (double-click the row)."}</div>
      {!extra && <div><button type="button" className="qz-btn qz-ghost" disabled={!!off} onClick={reset}>Reset to curves</button></div>}
    </div>
  );
}
