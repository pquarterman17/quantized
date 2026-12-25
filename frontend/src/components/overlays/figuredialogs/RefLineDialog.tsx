// Format a reference line (plan item 56, P77): colour, width, dash, opacity and its label (text, or the value; where along the line and
// on which side). Opened by a double-click on the line or "Format…" in the Reference lines card. Same shell as the other object popups:
// Apply writes and stays open, OK closes, Cancel keeps what was applied, one undo step.
import { useRef, useState } from "react";

import { SHAPE_DASHES } from "../../../lib/shapeStyle";
import { edgeName } from "../../../lib/refLineEdge";
import { useApplySession } from "../../../lib/useApplySession";
import { formatRefLine } from "../../../store/objectFormat";
import { useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import ApplyButtons from "./ApplyButtons";
import ColorField from "./ColorField";
import PopupTabs from "./PopupTabs";
import { draftFromRefLine, refLinePatch, type RefDash, type RefLineDraft } from "./refline/refLineDraft";
import DialogSubject from "./DialogSubject";

const TABS = ["Line", "Label"] as const;
const row = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;
const lbl = { margin: 0, minWidth: 96 } as const;

export default function RefLineDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const line = useApp((s) => s.refLines.find((r) => r.id === id));
  const [draft, setDraft] = useState<RefLineDraft | null>(() => (line ? draftFromRefLine(line) : null));
  const touched = useRef(new Set<keyof RefLineDraft>());
  const [tab, setTab] = useState<(typeof TABS)[number]>("Line");
  const inSession = useApplySession("format reference line");
  if (!line || !draft) return <div className="qzk-ds-meta">This reference line no longer exists.</div>;
  const set = <K extends keyof RefLineDraft>(key: K, value: RefLineDraft[K]) => {
    touched.current.add(key);
    setDraft((d) => (d ? { ...d, [key]: value } : d));
  };
  const apply = () => {
    inSession(() => formatRefLine(id, (cur) => refLinePatch(cur, draft, touched.current)));
    touched.current.clear();
  };
  const noLabel = draft.label.trim() === "" && !draft.showValue;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 380 }}>
      <DialogSubject name={edgeName(line) || `${line.axis.toUpperCase()} = ${line.value}`} />
      <PopupTabs tabs={TABS} tab={tab} onTab={setTab} label="Reference line settings" idPrefix="refline" />
      <div role="tabpanel" id="refline-panel" aria-labelledby={`refline-tab-${tab}`} style={{ minHeight: 170 }}>
        {tab === "Line" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <ColorField label="Line colour" value={draft.color} onChange={(c) => set("color", c)} autoLabel="Plot's text colour" />
            <div style={row}>
              <label className="qzk-field-lbl" style={lbl} htmlFor="refline-w">Width (pt)</label>
              <input id="refline-w" type="text" className="qz-input" style={{ width: 64 }} value={draft.width} onChange={(e) => set("width", e.target.value)} />
            </div>
            <div style={row}>
              <label className="qzk-field-lbl" style={lbl} htmlFor="refline-dash">Dash</label>
              <Select id="refline-dash" aria-label="Reference line dash" options={[{ value: "default", label: "Dashed (default)" }, ...SHAPE_DASHES.filter((d) => d.id !== "dash").map((d) => ({ value: d.id, label: d.label }))]} value={draft.dash} onChange={(e) => set("dash", e.target.value as RefDash)} />
            </div>
            <div style={row}>
              <label className="qzk-field-lbl" style={lbl} htmlFor="refline-op">Opacity (%)</label>
              <input id="refline-op" type="text" className="qz-input" style={{ width: 64 }} value={draft.opacity} onChange={(e) => set("opacity", e.target.value)} />
            </div>
          </div>
        )}
        {tab === "Label" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={row}>
              <label className="qzk-field-lbl" style={lbl} htmlFor="refline-text">Text</label>
              <input id="refline-text" type="text" className="qz-input" style={{ width: 200 }} value={draft.label} onChange={(e) => set("label", e.target.value)} />
            </div>
            <Checkbox checked={draft.showValue} ariaLabel="Show the value" onChange={(v) => set("showValue", v)}>Show the value when the text is empty</Checkbox>
            <fieldset disabled={noLabel} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10, opacity: noLabel ? 0.5 : 1 }}>
              <div style={row}>
                <label className="qzk-field-lbl" style={lbl} htmlFor="refline-pos">Position</label>
                <Select id="refline-pos" aria-label="Label position" options={[{ value: "default", label: "Where it stands now" }, { value: "s", label: "Start" }, { value: "m", label: "Middle" }, { value: "e", label: "End" }]} value={draft.labelPos} onChange={(e) => set("labelPos", e.target.value as RefLineDraft["labelPos"])} />
              </div>
              <div style={row}>
                <label className="qzk-field-lbl" style={lbl} htmlFor="refline-side">Side</label>
                <Select id="refline-side" aria-label="Label side" options={line.axis !== "x" ? [{ value: "a", label: "Above the line" }, { value: "b", label: "Below the line" }] : [{ value: "a", label: "Right of the line" }, { value: "b", label: "Left of the line" }]} value={draft.labelSide} onChange={(e) => set("labelSide", e.target.value as "a" | "b")} />
              </div>
            </fieldset>
            {noLabel && <div className="qzk-helptext">Type a text, or show the value, to place the label.</div>}
          </div>
        )}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <ApplyButtons onOk={() => { apply(); onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
