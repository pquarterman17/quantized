// The place of ONE PANEL on its page (Arrange panels, docs/panels_own_contract.md section 11): left, top, width and height of its
// frame, typed in percent of the page or in the page's own unit (Page setup). Apply writes `PanelView.place`; a place equal to
// Origin's own frame is no override. The popup session is one undo step. Mounted in the lazy `FigureDialogs` host.

import { useState } from "react";

import { placeFromUnits, placeIssue, placeOfRect, placeToUnits, type PlaceUnits } from "../../../lib/panelPlace";
import { useApplySession } from "../../../lib/useApplySession";
import { clearPanelPlace, setPanelPlace } from "../../../store/panelArrange";
import { useApp } from "../../../store/useApp";
import ApplyButtons from "./ApplyButtons";
import { usePanelScope } from "./usePanelScope";

const NAMES = ["Left", "Top", "Width", "Height"] as const;
const round = (v: number): string => String(Math.round(v * 1e4) / 1e4);

export default function PanelPlaceDialog({ panel, onClose }: { panel: string; onClose: () => void }) {
  const ctx = usePanelScope({ panel });
  const pageSetup = useApp((s) => s.pageSetup);
  const [inUnit, setInUnit] = useState(false);
  const units: PlaceUnits = inUnit && pageSetup ? { unit: pageSetup.unit, width: pageSetup.width, height: pageSetup.height } : { unit: null, width: 100, height: 100 };
  const [text, setText] = useState<string[] | null>(null);
  const inSession = useApplySession("place panel");
  const [issue, setIssue] = useState("");
  if (!ctx?.shown.pageRect) return <p className="qzk-analysis-input-issue warning" role="status">This panel is no longer on the page, or the page has no place for it.</p>;
  const base = ctx.base.pageRect ? placeOfRect(ctx.base.pageRect) : undefined;
  const shown = placeOfRect(ctx.shown.pageRect);
  const fields = text ?? placeToUnits(shown, units).map(round);
  const switchUnit = (next: boolean) => {
    // keep the numbers the panel has, shown in the other unit
    const nu: PlaceUnits = next && pageSetup ? { unit: pageSetup.unit, width: pageSetup.width, height: pageSetup.height } : { unit: null, width: 100, height: 100 };
    const typed = fields.map(Number);
    setInUnit(next);
    if (text && typed.every(Number.isFinite)) setText(placeToUnits(placeFromUnits(typed, units), nu).map(round));
    else setText(null);
  };
  const apply = (): boolean => {
    const nums = fields.map(Number);
    if (fields.some((f) => f.trim() === "") || !nums.every(Number.isFinite)) return fail("left, top, width and height must be numbers");
    const rect = placeFromUnits(nums, units);
    const bad = placeIssue(rect);
    if (bad) return fail(bad);
    const r = inSession(() => setPanelPlace(panel, rect, base, "place panel"));
    if (!r.ok) return fail(r.reason);
    setIssue("");
    setText(null);
    return true;
  };
  function fail(why: string): false {
    setIssue(`Not applied: ${why}.`);
    return false;
  }
  const label = units.unit === null ? "% of the page" : units.unit;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 340 }}>
      <div className="qzk-ds-meta">{`Panel ${ctx.index + 1}${ctx.sheet ? ` · “${ctx.sheet}”` : ""} · the frame (the plot area, axes outside it)`}</div>
      {NAMES.map((n, i) => (
        <label key={n} className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "70px 90px 1fr", alignItems: "center", gap: 8 }}>
          <span>{n}</span>
          <input className="qz-input qz-num" aria-label={n} value={fields[i]} onChange={(e) => setText(fields.map((f, j) => (j === i ? e.target.value : f)))} />
          <span className="qzk-ds-meta">{label}</span>
        </label>
      ))}
      <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "70px 1fr", alignItems: "center", gap: 8 }}>
        <span>Units</span>
        <select className="qz-select" aria-label="Units" value={inUnit && pageSetup ? "unit" : "percent"} onChange={(e) => switchUnit(e.target.value === "unit")}>
          <option value="percent">percent of the page</option>
          {pageSetup && <option value="unit">{pageSetup.unit} (the page's unit)</option>}
        </select>
      </label>
      {inUnit && pageSetup?.aspectDerived && <div className="qzk-helptext" role="note">This page's size is not Origin's own: only its proportions are, so a length here is measured on the size set in Page setup.</div>}
      <div className="qzk-helptext" role="note">Measured from the top left of the page. A panel may overlap another or stand partly past the page's right or bottom edge (at least half of it stays on the page); the one lower on the page, then further right, is on top.</div>
      {issue && <p className="qzk-analysis-input-issue warning" role="alert">{issue}</p>}
      <div style={{ display: "flex", gap: 6, justifyContent: "space-between", marginTop: 4 }}>
        <button className="qz-btn" disabled={ctx.own?.place === undefined} title="Put this panel back where Origin has it; its other settings stay" onClick={() => { inSession(() => clearPanelPlace(panel)); setText(null); }}>Origin’s place</button>
        <ApplyButtons onOk={() => { if (apply()) onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
