// The axis popup's "Labels" tab (plan item 54: P21-P24, P30): show or hide the tick labels, their colour, font, bold, size
// and angle (on Y too), and the special ticks -- each typed tick (Tick positions, Scale tab) with a colour, a length and
// a grid line of its own. Draft keys: `lib/axisLinesModel.ts`; canvas `lib/axisLabelsDraw.ts`; export `calc/axis_labels.py`.

import AxisTextInput from "./AxisTextInput";
import type { SizePresetKind } from "../../../lib/sizePresets";
import { useEffect, useState, type ReactNode } from "react";

import type { AxisDraft } from "../../../lib/axisDialogModel";
import { useActiveDataset } from "../../../store/useApp";
import { emptySpecial, type SpecialDraft } from "../../../lib/axisLinesModel";
import { fetchFigureFonts, type FigureFonts } from "../../../lib/api/figureRenderInfo";
import type { AxisId } from "../../../store/figureDialogs";
import { fontNote, fontOptions } from "../../workshops/figurebuilder/TypographyPanel";
import AxisColorField from "./AxisColorField";

const NAMES: Record<AxisId, string> = { x: "X axis", y: "Y axis", y2: "Y2 (right) axis" };
const FAMILY = /^[\w .,()+-]{1,64}$/;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "150px 1fr", alignItems: "center", gap: 8 }}>
      <span>{label}</span>
      {children}
    </label>
  );
}

/** The positions typed under Tick positions (blank or invalid entries left out). */
export const typedPositions = (tickAt: string): number[] =>
  tickAt.trim() === "" ? [] : tickAt.split(",").map((t) => Number(t.trim())).filter((v, i, all) => Number.isFinite(v) && all.indexOf(v) === i).slice(0, 50);

interface Props {
  axis: AxisId;
  draft: AxisDraft;
  set: <K extends keyof AxisDraft>(k: K, v: AxisDraft[K]) => void;
  blocked: string | null;
}

export default function AxisLabelsTab({ axis, draft, set, blocked }: Props) {
  const n = NAMES[axis];
  const [fonts, setFonts] = useState<FigureFonts | null>(null);
  useEffect(() => {
    let live = true;
    fetchFigureFonts().then((list) => live && setFonts(list), () => undefined); // offline: the picker keeps the current value
    return () => {
      live = false;
    };
  }, []);
  const options = fontOptions(fonts, draft.labelFamily || undefined).filter((o) => o.value === "" || FAMILY.test(o.value));
  options[0] = { value: "", label: "(as the graph)" };
  const note = fontNote(fonts, draft.labelFamily || undefined);
  const text = (k: "size" | "rotate", label: string, placeholder: string, presets?: SizePresetKind) => (
    <Row label={label}>
      <AxisTextInput label={`${n} ${label}`} value={draft[k]} placeholder={placeholder} presets={presets} onText={(v) => set(k, v)} />
    </Row>
  );
  const positions = typedPositions(draft.tickAt);
  const columns = useActiveDataset()?.data.labels ?? [];
  const setSpecial = (at: number, patch: Partial<SpecialDraft>) => set("specials", { ...draft.specials, [String(at)]: { ...(draft.specials[String(at)] ?? emptySpecial), ...patch } });
  return (
    <fieldset disabled={blocked !== null} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
      {blocked && <div className="qzk-helptext" role="note">Labels: {blocked}</div>}
      <h3 style={{ margin: "4px 0" }}>{n} — tick labels</h3>
      {axis !== "y2" && (
        <Row label="Labels from column">
          <select className="qz-select" aria-label={`${n} Labels from column`} value={draft.labelFrom} disabled={draft.tickAt.trim() !== ""} title={draft.tickAt.trim() !== "" ? "Typed tick positions win: clear them to take the labels from a column" : "A tick at each row's value of this axis, labelled with that row's text; the column is kept by name"} onChange={(e) => set("labelFrom", e.target.value)}>
            <option value="">(none: automatic ticks)</option>
            {draft.labelFrom && !columns.includes(draft.labelFrom) && <option value={draft.labelFrom}>{draft.labelFrom} (gone)</option>}
            {columns.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Row>
      )}
      <Row label="Show labels">
        <input type="checkbox" aria-label={`${n} Show tick labels`} checked={draft.labelShow} onChange={(e) => set("labelShow", e.target.checked)} />
      </Row>
      <Row label="Label color">
        <AxisColorField label={`${n} Tick label color`} value={draft.labelColor} onChange={(v) => set("labelColor", v)} />
      </Row>
      <Row label="Font">
        <select className="qz-select" aria-label={`${n} Tick label font`} value={draft.labelFamily} onChange={(e) => set("labelFamily", e.target.value)}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Row>
      {note && <div className="qzk-helptext" role="status">{note}</div>}
      <Row label="Bold">
        <input type="checkbox" aria-label={`${n} Tick label bold`} checked={draft.labelBold} onChange={(e) => set("labelBold", e.target.checked)} />
      </Row>
      {text("size", "Tick label size (pt)", "auto", "font")}
      {text("rotate", "Tick label angle (°)", "0")}
      <div className="qzk-helptext">The angle turns the labels counter-clockwise about their end, -90 to 90. The text itself (number format, prefix, suffix, typed labels) is on the Scale tab.</div>
      <h3 style={{ margin: "4px 0" }}>Special ticks</h3>
      {positions.length === 0 ? (
        <div className="qzk-helptext">Type tick positions under Ticks on the Scale tab (for example 0, 0.5, 1); each can then have a color, a length and a grid line of its own here.</div>
      ) : (
        positions.map((at) => {
          const sp = draft.specials[String(at)] ?? emptySpecial;
          return (
            <div key={at} role="group" aria-label={`${n} tick ${at}`} style={{ display: "grid", gridTemplateColumns: "56px 1fr 70px auto", gap: 6, alignItems: "center" }}>
              <span className="qz-num">{at}</span>
              <AxisColorField label={`${n} tick ${at} color`} value={sp.color} onChange={(v) => setSpecial(at, { color: v })} />
              <input className="qz-input qz-num" aria-label={`${n} tick ${at} length (pt)`} value={sp.length} placeholder="length" onChange={(e) => setSpecial(at, { length: e.target.value })} />
              <label className="qzk-field-lbl" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                <input type="checkbox" aria-label={`${n} tick ${at} grid line`} checked={sp.grid} onChange={(e) => setSpecial(at, { grid: e.target.checked })} />
                grid
              </label>
              {sp.grid && (
                <>
                  <span />
                  <AxisColorField label={`${n} tick ${at} grid color`} value={sp.gridColor} onChange={(v) => setSpecial(at, { gridColor: v })} />
                  <input className="qz-input qz-num" aria-label={`${n} tick ${at} grid width (pt)`} value={sp.gridWidth} placeholder="width" onChange={(e) => setSpecial(at, { gridWidth: e.target.value })} />
                  <span />
                </>
              )}
            </div>
          );
        })
      )}
    </fieldset>
  );
}
