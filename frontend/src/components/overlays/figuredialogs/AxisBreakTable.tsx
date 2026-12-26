// The axis popup's break table: every break of an axis (up to the app's limit) as a row -- from, to, gap in percent of the
// axis, the share of the axis the part after the break takes, and that part's own step -- plus, on X, the choice to break
// as ONE axis. Screen and export read the same values (`lib/axisBreakLook.ts`, `calc/axis_break_look.py`).

import { useApp } from "../../../store/useApp";
import { focusedXBreaks } from "../../Stage/useEffectiveComposition";
import { emptyBreakRow, type BreakRowDraft } from "../../../lib/axisBreakDraft";
import { MAX_AXIS_BREAKS } from "../../../lib/axisFormat";
import type { AxisDraft } from "../../../lib/axisDialogModel";
import type { AxisId } from "../../../store/figureDialogs";
import { Button } from "../../primitives/ButtonSelect";
import Icon from "../../primitives/Icon";
import { MINUS } from "../../../lib/glyphPaths";

const COLUMNS: { key: keyof BreakRowDraft; label: string; tip?: string; look?: boolean }[] = [
  { key: "from", label: "From" },
  { key: "to", label: "To" },
  { key: "gap", label: "Gap %", tip: "The gap that stands for the cut stretch, in percent of the axis (blank: the usual small gap).", look: true },
  { key: "share", label: "After %", tip: "The part after this break takes this percent of the axis (blank: the same scale as before the break).", look: true },
  { key: "step", label: "Step", tip: "Tick step of the part after this break (blank: the axis step).", look: true },
];

interface Props {
  axis: AxisId;
  draft: AxisDraft;
  set: <K extends keyof AxisDraft>(k: K, v: AxisDraft[K]) => void;
  /** Why the plot cannot draw the break fields (a statistics plot), or null. */
  why: string | null;
  /** The popup's own name for the axis, for the field labels. */
  name: string;
}

export default function AxisBreakTable({ axis, draft, set, why, name }: Props) {
  // A break drawn as side-by-side panels keeps today's look: the gap, share and step fields do nothing there.
  const panels = useApp((s) => s.stackMode || s.facetKey !== null || !!s.composition || !!focusedXBreaks(s)?.length);
  // Horizontal bars turn the plot: its X is the vertical category axis, which a break does not cut.
  const turned = useApp((s) => Object.values(s.seriesStyles).some((v) => v?.bars === "horizontal"));
  const oneWhy = why ?? (panels ? "Not on a multi-panel layout (Plot ▸ Panels and overlays)." : turned ? "Not with horizontal bars (the graph is turned)." : null);
  const lookWhy = why ?? (panels ? "not on a multi-panel layout (Plot ▸ Panels and overlays) yet." : null);
  const rows = draft.breakRows;
  const edit = (i: number, key: keyof BreakRowDraft, v: string) => set("breakRows", rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  const x = axis === "x";
  return (
    <>
      <h3 style={{ margin: "4px 0" }}>Break</h3>
      {x && (
        <label className="qzk-field-lbl" style={{ display: "flex", gap: 8, alignItems: "center" }} title={oneWhy ?? "One axis with a gap and the break mark, instead of side-by-side panels."}>
          <input type="checkbox" aria-label="X Break as one axis" checked={draft.breakOne} disabled={!!oneWhy} onChange={(e) => set("breakOne", e.target.checked)} />
          <span>Break as one axis</span>
        </label>
      )}
      {x && !draft.breakOne && <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>Side-by-side panels: Plot ▸ Axes ▸ Break x-axis at gaps…</div>}
      {(!x || draft.breakOne) && (
        <table aria-label={`${name} breaks`} style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr>{COLUMNS.map((c) => <th key={c.key} title={c.tip} style={{ textAlign: "left", fontWeight: 500, fontSize: 11 }}>{c.label}</th>)}<th /></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {COLUMNS.map((c) => (
                  <td key={c.key}>
                    <input
                      className="qz-input qz-num"
                      style={{ width: 62 }}
                      aria-label={c.look ? `${name} Break ${i + 1} ${c.label}` : `${name} Break ${i ? `${i + 1} ` : ""}${c.key}`}
                      value={r[c.key]}
                      placeholder={c.look ? "auto" : "none"}
                      disabled={c.look ? !!lookWhy : !!why}
                      title={(c.look ? lookWhy : why) ?? c.tip}
                      onChange={(e) => edit(i, c.key, e.target.value)}
                    />
                  </td>
                ))}
                <td>
                  <Button type="button" aria-label={`${name} Remove break ${i + 1}`} disabled={!!why} onClick={() => set("breakRows", rows.length > 1 ? rows.filter((_r, j) => j !== i) : [emptyBreakRow()])}><Icon d={MINUS} /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(!x || draft.breakOne) && rows.length < MAX_AXIS_BREAKS && (
        <Button type="button" style={{ alignSelf: "flex-start" }} disabled={!!why} onClick={() => set("breakRows", [...rows, emptyBreakRow()])}>Add break</Button>
      )}
    </>
  );
}
