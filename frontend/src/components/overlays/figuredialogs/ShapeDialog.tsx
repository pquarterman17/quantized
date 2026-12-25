// Format a line, arrow, rectangle, ellipse, polyline, polygon, curve or freehand stroke (plan item 56, P69 to P74): the popup of a drawn shape, opened by a double-click on it
// or "Format…" in its right-click menu. Same shell as the Note, Axis and Plot details popups: tabs over one draft, Apply writes and
// keeps it open, OK applies and closes, Cancel keeps what was applied, one undo step for the session. `shapeDraft.ts` turns the
// draft into the store patch; only what was touched is written.
import { useRef, useState } from "react";

import { useApplySession } from "../../../lib/useApplySession";
import { formatShape } from "../../../store/objectFormat";
import { useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import ApplyButtons from "./ApplyButtons";
import PopupTabs from "./PopupTabs";
import { draftFromShape, isClosedKind, isHeadKind, shapePatch, type ShapeDraft } from "./shape/shapeDraft";
import ShapeFillTab from "./shape/ShapeFillTab";
import ShapeHeadsTab from "./shape/ShapeHeadsTab";
import ShapeLineTab, { type SetShape } from "./shape/ShapeLineTab";
import { isMeasureKind } from "../../../lib/shapeMeasureFields";

export interface ShapeConvArg {
  toPage: { x1: number; y1: number; x2: number; y2: number; pts?: [number, number][] };
  toData: { x1: number; y1: number; x2: number; y2: number; pts?: [number, number][] };
}

export default function ShapeDialog({ id, conv, onClose }: { id: string; conv?: ShapeConvArg; onClose: () => void }) {
  const shape = useApp((s) => s.shapes.find((x) => x.id === id));
  const [draft, setDraft] = useState<ShapeDraft | null>(() => (shape ? draftFromShape(shape) : null));
  const touched = useRef(new Set<keyof ShapeDraft>());
  const tabs = ["Line", ...(shape && isHeadKind(shape.kind) ? ["Heads"] : []), ...(shape && isClosedKind(shape.kind) ? ["Fill"] : []), ...(shape && !isMeasureKind(shape.kind) ? ["Position"] : [])];
  const [tab, setTab] = useState("Line");
  const inSession = useApplySession("format shape");
  if (!shape || !draft) return <div className="qzk-ds-meta">This shape no longer exists.</div>;

  const set: SetShape = (key, value) => {
    touched.current.add(key);
    setDraft((d) => (d ? { ...d, [key]: value } : d));
  };
  const apply = () => {
    inSession(() => formatShape(id, (current) => shapePatch(current, draft, touched.current, conv)));
    touched.current.clear();
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 380 }}>
      <PopupTabs tabs={tabs} tab={tab} onTab={setTab} label="Shape settings" idPrefix="shape" />
      <div role="tabpanel" id="shape-panel" aria-labelledby={`shape-tab-${tab}`} style={{ minHeight: 190 }}>
        {tab === "Line" && <ShapeLineTab draft={draft} set={set} legacyDash={isMeasureKind(shape.kind)} />}
        {tab === "Heads" && <ShapeHeadsTab draft={draft} set={set} />}
        {tab === "Fill" && <ShapeFillTab draft={draft} set={set} />}
        {tab === "Position" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <label className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }} htmlFor="shape-pin">Pinned to</label>
              <Select
                id="shape-pin"
                aria-label="Shape pinned to"
                disabled={!conv}
                options={[{ value: "data", label: "Data (follows zoom)" }, { value: "page", label: "Page (stays on zoom)" }]}
                value={draft.pin}
                onChange={(e) => set("pin", e.target.value as "data" | "page")}
              />
            </div>
            {!conv && <div className="qzk-helptext">Open the shape from the graph (double-click it) to change what it is pinned to.</div>}
          </div>
        )}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <ApplyButtons onOk={() => { apply(); onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
