// The axis popup's "Line & ticks" tab (plan item 54: P12-P15, P18, P19, P91): the axis line, the length and width of the
// ticks, the opposite side and the grid's width and minor look. The draft keys are `AxisDraft`'s (`lib/axisLinesModel.ts`);
// the same values reach the canvas (`lib/axisLinesDraw.ts`) and the export (`calc/axis_lines.py`).

import type { ReactNode } from "react";

import type { AxisId } from "../../../store/figureDialogs";
import type { AxisDraft } from "../../../lib/axisDialogModel";
import AxisColorField from "./AxisColorField";
import AxisTextInput from "./AxisTextInput";
import type { SizePresetKind } from "../../../lib/sizePresets";
import IconSelect from "../../primitives/IconSelect";
import { dashOptions } from "../../primitives/iconPictures";
import { DASH_NAMES } from "../../../lib/dashListUi";

const NAMES: Record<AxisId, string> = { x: "X axis", y: "Y axis", y2: "Y2 (right) axis" };
const DIRS = [["out", "Out"], ["in", "In"], ["both", "In & out"], ["none", "None"]] as const;
export const GRID_DASHES = ["dash", "dot", "dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot"] as const;
const GRID_DASH_NAME: Record<string, string> = { dash: "Dash", dot: "Dot", ...DASH_NAMES };
const GRID_DASH_OPTIONS = [{ value: "same", label: "Same as major", icon: null }, ...dashOptions(["solid", ...GRID_DASHES], GRID_DASH_NAME)];

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "150px 1fr", alignItems: "center", gap: 8 }}>
      <span>{label}</span>
      {children}
    </label>
  );
}

interface Props {
  axis: AxisId;
  draft: AxisDraft;
  set: <K extends keyof AxisDraft>(k: K, v: AxisDraft[K]) => void;
  /** A right axis (Y2 or Y3+) is drawn, so a Y axis' opposite side is taken. */
  rightTaken: boolean;
  /** The plot's axis box is on: it already draws the four sides. */
  frame: boolean;
  /** Why this plot's axes do not take these fields (a statistics plot, small multiples), or null. */
  blocked: string | null;
}

export default function AxisLinesTab({ axis, draft, set, rightTaken, frame, blocked }: Props) {
  const n = NAMES[axis];
  const text = (k: "lineWidth" | "majorLen" | "majorWidth" | "minorLen" | "minorWidth" | "gridWidth" | "gridMinorWidth", label: string, placeholder = "default", presets?: SizePresetKind) => (
    <Row label={label}>
      <AxisTextInput label={`${n} ${label}`} value={draft[k]} placeholder={placeholder} presets={presets} onText={(v) => set(k, v as never)} />
    </Row>
  );
  const color = (k: "lineColor" | "gridMinorColor", label: string) => (
    <Row label={label}>
      <AxisColorField label={`${n} ${label}`} value={draft[k]} onChange={(v) => set(k, v)} />
    </Row>
  );
  const dirSelect = <K extends "ticks" | "minorDir">(k: K, label: string, extra?: ReactNode) => (
    <Row label={label}>
      <select className="qz-select" aria-label={`${n} ${label}`} value={draft[k]} onChange={(e) => set(k, e.target.value as AxisDraft[K])}>
        {extra}
        {DIRS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </Row>
  );
  const why =
    axis === "y2" ? "The Y2 axis is itself the right side."
    : axis === "y" && rightTaken ? "The right side is taken by a Y2 axis."
    : axis === "x" && draft.topKind !== "none" ? "The top side is taken by this axis' Top axis."
    : draft.offset.trim() !== "" && Number(draft.offset) !== 0 ? "An offset axis has no opposite side."
    : null;
  const opp = (k: "oppLine" | "oppTicks" | "oppLabels", label: string, hint?: string) => (
    <Row label={label}>
      <input
        type="checkbox"
        aria-label={`${n} Opposite ${label.toLowerCase()}`}
        disabled={why !== null}
        checked={draft[k]}
        title={hint}
        onChange={(e) => set(k, e.target.checked)}
      />
    </Row>
  );
  const side = axis === "x" ? "top" : "right";
  // With the box on, only a line the file turned off can be shown or hidden here: the box draws every other one.
  const boxed = frame && !draft.linesOff?.includes("own");
  return (
    <fieldset disabled={blocked !== null} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
      {blocked && <div className="qzk-helptext" role="note">Line &amp; ticks: {blocked}</div>}
      <h3 style={{ margin: "4px 0" }}>{n} — line</h3>
      <Row label="Axis line">
        <select className="qz-select" aria-label={`${n} Axis line`} value={frame && draft.lineShow !== "hide" ? "show" : draft.lineShow} disabled={boxed} title={boxed ? "The axis box draws this line. To hide it, turn the box off (Plot, Axis box)" : undefined} onChange={(e) => set("lineShow", frame && e.target.value === "show" ? "default" : (e.target.value as AxisDraft["lineShow"]))}>
          {!frame && <option value="default">As now</option>}
          <option value="show">Shown</option>
          <option value="hide">Hidden</option>
        </select>
      </Row>
      {text("lineWidth", "Line width (pt)", "default", "line")}
      {color("lineColor", "Line color")}
      <h3 style={{ margin: "4px 0" }}>Ticks</h3>
      {dirSelect("ticks", "Major direction")}
      {text("majorLen", "Major length (pt)", "default", "tick")}
      {text("majorWidth", "Major width (pt)", "default", "line")}
      {dirSelect("minorDir", "Minor direction", <option value="same">Same as major</option>)}
      {text("minorLen", "Minor length (pt)", "default", "tick")}
      {text("minorWidth", "Minor width (pt)", "default", "line")}
      <div className="qzk-helptext">Minor ticks are drawn on a linear axis with a Minor ticks count (Scale tab). Lengths and widths are in points; left blank, the canvas and the export keep their own. X-break panels keep their plain axes.</div>
      <h3 style={{ margin: "4px 0" }}>Opposite side ({side})</h3>
      {why && <div className="qzk-helptext" role="note">{why}</div>}
      {opp("oppLine", "Line", !frame ? undefined : draft.linesOff?.includes("line") && !draft.oppLine ? "This side is hidden. Tick to show it" : "The axis box draws this side. Ticked, it takes the axis line's width and color")}
      {opp("oppTicks", "Ticks")}
      {opp("oppLabels", "Labels")}
      <h3 style={{ margin: "4px 0" }}>Grid</h3>
      {text("gridWidth", "Grid width (pt)", "1 px", "line")}
      <Row label="Minor dash">
        <IconSelect aria-label={`${n} Minor grid dash`} value={draft.gridMinorDash} options={GRID_DASH_OPTIONS} onChange={(v) => set("gridMinorDash", v as AxisDraft["gridMinorDash"])} />
      </Row>
      {color("gridMinorColor", "Minor grid color")}
      {text("gridMinorWidth", "Minor grid width (pt)", "as major", "line")}
      <div className="qzk-helptext">Which grid lines show, and the major colour and dash, are on the Scale tab (Line &amp; grid).</div>
    </fieldset>
  );
}
