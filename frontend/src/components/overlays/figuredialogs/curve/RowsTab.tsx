// Plot details > Rows: which rows THIS curve draws and analyses (audit row C61; lib/curveRows.ts is the one resolver). From and
// to are the worksheet's own row numbers (1-based, as its row header shows them); every = every n-th row from the first. All
// blank = every row. It wins over the plot-wide window for this curve, and a fit or statistic on the curve reads the same rows.
// Disabled, with the reason, on a layout that draws every row of its panels.

import { curveRowsLayoutRefusal, resolveCurveRows, sanitizeCurveRows, type CurveRows } from "../../../../lib/curveRows";
import { useApp } from "../../../../store/useApp";
import BufferedNumberField from "../../../primitives/BufferedNumberField";
import { tabRow, type CurveTabProps } from "./curveTabProps";
import { Button } from "../../../primitives/ButtonSelect";

export default function RowsTab({ channel, style, setSeriesStyle, ctx }: CurveTabProps) {
  const refusal = useApp((s) => curveRowsLayoutRefusal(s));
  const setStatus = useApp((s) => s.setStatus);
  const rows = style.rows;
  const n = ctx.rowCount;
  const span = resolveCurveRows(rows, null, n);
  const put = (patch: Partial<CurveRows>): void => {
    const next: CurveRows = { ...rows, ...patch };
    for (const k of Object.keys(next) as (keyof CurveRows)[]) if (next[k] === undefined) delete next[k];
    if (Object.keys(next).length === 0) return setSeriesStyle(channel, { rows: undefined });
    const clean = sanitizeCurveRows(next);
    if (!clean) return setStatus("The last row is before the first row, or a number is not a whole row number: the rows were not changed.");
    setSeriesStyle(channel, { rows: clean });
  };
  const num = (v: number | undefined): number | undefined => (v === undefined ? undefined : Number.isInteger(v) ? v : NaN);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {refusal && <div role="status" className="qzk-ds-meta" style={{ color: "var(--warn)" }}>Not available: {refusal}.</div>}
      <div style={tabRow}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>From row</span>
        <BufferedNumberField value={rows?.from === undefined ? undefined : rows.from + 1} min={1} max={Math.max(n, 1)} width={64} disabled={!!refusal} placeholder="first" aria-label="First row of this curve" title="First worksheet row this curve draws and analyses (blank: the first)" onValue={(v) => { const w = num(v); put({ from: w === undefined ? undefined : w - 1 }); }} />
        <span className="qzk-field-lbl" style={{ margin: 0 }}>to row</span>
        <BufferedNumberField value={rows?.to === undefined ? undefined : rows.to + 1} min={1} max={Math.max(n, 1)} width={64} disabled={!!refusal} placeholder="last" aria-label="Last row of this curve" title="Last worksheet row this curve draws and analyses (blank: the last)" onValue={(v) => { const w = num(v); put({ to: w === undefined ? undefined : w - 1 }); }} />
        <span className="qzk-field-lbl" style={{ margin: 0 }}>every</span>
        <BufferedNumberField value={rows?.every} min={2} max={100000} width={56} disabled={!!refusal} placeholder="1" aria-label="Every n-th row of this curve" title="Use every n-th row, counting from the first (blank: every row)" onValue={(v) => put({ every: num(v) })} />
      </div>
      <div className="qzk-ds-meta" role="status">
        {rows ? `${span.refusal ?? `${span.label} of ${n.toLocaleString()} (${span.count.toLocaleString()} row${span.count === 1 ? "" : "s"})`}. Fits and statistics on this curve read the same rows.${span.every > 1 ? " With every n-th the curve is drawn as separate points; the line does not join them." : ""}` : "Every row (or the graph's own row window, if it has one)."}
      </div>
      <div>
        <Button type="button" variant="ghost" disabled={!rows || !!refusal} onClick={() => setSeriesStyle(channel, { rows: undefined })}>All rows</Button>
      </div>
    </div>
  );
}
