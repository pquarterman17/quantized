// The Levels and lines tab of the map popup: the kind (colours, contour lines, filled contours), how the levels are given
// (count, from / to / step, typed list), minor levels and spacing, and the lines (colour, width, dash, every n-th thicker,
// labels). Fields that cannot apply are disabled WITH the reason beside them: a 3-D view has no contours; a kind without
// lines has no line style; a kind with no contours has no levels.

import { useEffect, useState } from "react";

import { DASH_KINDS, DASH_NAMES, parseDashText } from "../../../lib/dashListUi";
import { BAR_DIGITS_MAX } from "../../../lib/mapLook";
import { DEFAULT_LABEL_DIGITS, DEFAULT_LABEL_PX, DEFAULT_LINE_WIDTH, EVERY_RANGE, LABEL_SIZE_RANGE, LEVEL_COUNT_RANGE, LINE_WIDTH_RANGE, MAP_KINDS, MAX_MINOR, type MapKind, type MapLevelsLook, type MapLinesLook, hasLinesOf } from "../../../lib/mapLookContour";
import IconSelect from "../../primitives/IconSelect";
import { dashOptions } from "../../primitives/iconPictures";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import { Checkbox } from "../../primitives/Checkbox";
import ColorField from "./ColorField";
import { pxToPt, ptToPx } from "./FontFields";
import type { ColourDraft } from "./mapColourDraft";

const KIND_NAMES: Record<MapKind, string> = {
  heat: "Colours (heat map)",
  heatLines: "Colours with contour lines",
  filled: "Filled contours",
  filledLines: "Filled contours with lines",
  lines: "Contour lines only",
};

interface Props {
  draft: ColourDraft;
  patch: (p: Partial<ColourDraft>) => void;
  /** What the app-wide Contour toggle and card say today: the kind and count an unset look shows. */
  legacyOn: boolean;
  legacyCount: number;
  on3d: boolean;
}

const DASH_OPTIONS = dashOptions(DASH_KINDS, DASH_NAMES);
const row = { margin: 0, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;

export default function MapLevelsTab({ draft, patch, legacyOn, legacyCount, on3d }: Props) {
  const kind: MapKind = draft.kind ?? (legacyOn ? "heatLines" : "heat");
  const lv = draft.levels;
  const ln = draft.lines;
  const mode = lv.mode ?? "count";
  const contours = kind !== "heat" && !on3d;
  const lines = hasLinesOf(kind) && !on3d;
  const setLv = (p: Partial<MapLevelsLook>) => patch({ levels: { ...lv, ...p } });
  const setLn = (p: Partial<MapLinesLook>) => patch({ lines: { ...ln, ...p } });
  const drop = <K extends keyof MapLevelsLook>(k: K) => { const { [k]: _g, ...rest } = lv; patch({ levels: rest }); };
  const dropLn = <K extends keyof MapLinesLook>(k: K) => { const { [k]: _g, ...rest } = ln; patch({ lines: rest }); };
  const num = (k: "count" | "from" | "to" | "step" | "minor", v: number | undefined) => (v === undefined ? drop(k) : setLv({ [k]: v }));
  const lnNum = (k: "width" | "every" | "digits", v: number | undefined) => (v === undefined ? dropLn(k) : setLn({ [k]: v }));
  const [listText, setListText] = useState(lv.list?.join(" ") ?? "");
  useEffect(() => setListText(lv.list?.join(" ") ?? ""), [lv.list]);
  const parsedList = listText.trim() === "" ? [] : listText.split(/[\s,;]+/).filter(Boolean).map(Number);
  const listBad = parsedList.some((n) => !Number.isFinite(n));
  const dashText = ln.dashList?.join(" ") ?? "";
  const [dashDraft, setDashDraft] = useState(dashText);
  useEffect(() => setDashDraft(dashText), [dashText]);
  const colourMode = ln.colour !== undefined ? "one" : ln.palette ? "palette" : "auto";
  const whyNoContours = on3d ? "A 3-D view has no contours." : "This kind draws no contours.";
  const whyNoLines = on3d ? "A 3-D view has no contours." : "This kind draws no lines.";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label className="qzk-field-lbl" style={row}>Kind
        <select className="qz-select" aria-label="Map kind" disabled={on3d} title={on3d ? whyNoContours : undefined} value={kind} onChange={(e) => patch({ kind: e.target.value as MapKind })}>
          {MAP_KINDS.map((k) => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}
        </select>
      </label>
      {!contours && <div className="qzk-helptext" role="note">{whyNoContours}</div>}

      <div className="qzk-field-lbl" style={{ margin: "4px 0 0" }}>Levels</div>
      <label className="qzk-field-lbl" style={row}>Given as
        <select className="qz-select" aria-label="Levels given as" disabled={!contours} value={mode} onChange={(e) => setLv({ mode: e.target.value as MapLevelsLook["mode"] })}>
          <option value="count">A count</option>
          <option value="step">From, to and step</option>
          <option value="list">A list</option>
        </select>
      </label>
      {mode === "count" && (
        <label className="qzk-field-lbl" style={row}>Count
          <BufferedNumberField aria-label="Level count" width={64} disabled={!contours} min={LEVEL_COUNT_RANGE[0]} max={LEVEL_COUNT_RANGE[1]} value={lv.count ?? legacyCount} placeholder={String(legacyCount)} onValue={(v) => num("count", v === undefined ? undefined : Math.round(v))} />
        </label>
      )}
      {mode === "step" && (
        <div style={row}>
          <label className="qzk-field-lbl" style={row}>From <BufferedNumberField aria-label="Levels from" width={72} disabled={!contours} value={lv.from} placeholder="lowest" onValue={(v) => num("from", v)} /></label>
          <label className="qzk-field-lbl" style={row}>to <BufferedNumberField aria-label="Levels to" width={72} disabled={!contours} value={lv.to} placeholder="highest" onValue={(v) => num("to", v)} /></label>
          <label className="qzk-field-lbl" style={row}>step <BufferedNumberField aria-label="Levels step" width={72} disabled={!contours} min={Number.MIN_VALUE} value={lv.step} onValue={(v) => num("step", v)} /></label>
        </div>
      )}
      {mode === "list" && (
        <label className="qzk-field-lbl" style={row}>Values
          <input type="text" className="qz-input" aria-label="Level values" aria-invalid={listBad} disabled={!contours} style={{ flex: 1 }} placeholder="1 2 5 10" value={listText}
            onChange={(e) => { setListText(e.target.value); const n = e.target.value.split(/[\s,;]+/).filter(Boolean).map(Number); if (n.every((v) => Number.isFinite(v))) { if (n.length) setLv({ list: [...new Set(n)].sort((a, b) => a - b) }); else drop("list"); } }} />
        </label>
      )}
      <label className="qzk-field-lbl" style={row}>Minor levels between
        <BufferedNumberField aria-label="Minor levels" width={48} disabled={!contours} min={0} max={MAX_MINOR} value={lv.minor ?? 0} onValue={(v) => num("minor", v === undefined || v < 1 ? undefined : Math.round(v))} />
      </label>
      <label className="qzk-field-lbl" style={row} title={mode === "count" ? undefined : "A step or a list gives the levels themselves; spacing sets only the minor levels."}>Spacing
        <select className="qz-select" aria-label="Level spacing" disabled={!contours} value={lv.scale ?? "auto"} onChange={(e) => (e.target.value === "auto" ? drop("scale") : setLv({ scale: e.target.value as "linear" | "log" }))}>
          <option value="auto">Follow the colour scale</option>
          <option value="linear">Linear</option>
          <option value="log">Log</option>
        </select>
      </label>

      <div className="qzk-field-lbl" style={{ margin: "4px 0 0" }}>Lines</div>
      {!lines && contours && <div className="qzk-helptext" role="note">{whyNoLines}</div>}
      <label className="qzk-field-lbl" style={row}>Colour
        <select className="qz-select" aria-label="Line colour" disabled={!lines} value={colourMode} onChange={(e) => {
          const m = e.target.value;
          const { colour: _c, palette: _p, ...rest } = ln;
          patch({ lines: m === "one" ? { ...rest, colour: "#000000" } : m === "palette" ? { ...rest, palette: true } : rest });
        }}>
          <option value="auto">Automatic (ink, or the palette for lines only)</option>
          <option value="palette">From the palette</option>
          <option value="one">One colour</option>
        </select>
        {colourMode === "one" && <input type="color" aria-label="Line colour swatch" disabled={!lines} value={ln.colour ?? "#000000"} onChange={(e) => setLn({ colour: e.target.value })} />}
      </label>
      <label className="qzk-field-lbl" style={row}>Width (pt)
        <BufferedNumberField aria-label="Line width (pt)" presets="line" width={64} disabled={!lines} min={LINE_WIDTH_RANGE[0]} max={LINE_WIDTH_RANGE[1]} value={ln.width ?? DEFAULT_LINE_WIDTH} onValue={(v) => lnNum("width", v)} />
      </label>
      <label className="qzk-field-lbl" style={row}>Dash
        <IconSelect aria-label="Line dash" disabled={!lines} value={ln.dash ?? "solid"} options={DASH_OPTIONS} onChange={(k) => {
          const { dash: _d, dashList: _l, ...rest } = ln;
          patch({ lines: k === "solid" ? rest : k === "custom" ? { ...rest, dash: "custom", dashList: ln.dashList ?? [6, 3] } : { ...rest, dash: k } });
        }} />
        {ln.dash === "custom" && <input type="text" className="qz-input qz-num" style={{ width: 110 }} aria-label="Dash lengths" aria-invalid={dashDraft.trim() !== "" && parseDashText(dashDraft) === null} placeholder="6 3 1 3" disabled={!lines} value={dashDraft}
          onChange={(e) => { setDashDraft(e.target.value); const l = parseDashText(e.target.value); if (l) setLn({ dashList: l }); }} />}
      </label>
      <label className="qzk-field-lbl" style={row} title="Every n-th major line is drawn twice as thick; 0 draws none thicker.">Every n-th line thicker
        <BufferedNumberField aria-label="Every n-th line thicker" width={48} disabled={!lines} min={0} max={EVERY_RANGE[1]} value={ln.every ?? 0} onValue={(v) => lnNum("every", v === undefined || v < EVERY_RANGE[0] ? undefined : Math.round(v))} />
      </label>
      <Checkbox checked={ln.labels === true} disabled={!lines} onChange={(on) => (on ? setLn({ labels: true }) : dropLn("labels"))}>Label the lines</Checkbox>
      <div style={row}>
        <label className="qzk-field-lbl" style={row}>Digits
          <BufferedNumberField aria-label="Label digits" width={48} disabled={!lines || !ln.labels} min={0} max={BAR_DIGITS_MAX} value={ln.digits ?? DEFAULT_LABEL_DIGITS} onValue={(v) => lnNum("digits", v === undefined ? undefined : Math.round(v))} />
        </label>
        <label className="qzk-field-lbl" style={row}>Size (pt)
          <BufferedNumberField aria-label="Label size (pt)" presets="font" width={56} disabled={!lines || !ln.labels} min={Number(pxToPt(LABEL_SIZE_RANGE[0]))} max={Number(pxToPt(LABEL_SIZE_RANGE[1]))} value={Number(pxToPt(ln.size ?? DEFAULT_LABEL_PX))} onValue={(v) => (v === undefined ? dropLn("size" as never) : setLn({ size: ptToPx(String(v)) }))} />
        </label>
      </div>
      {lines && ln.labels && <ColorField label="Label colour" value={ln.labelColour} onChange={(c) => (c === undefined ? dropLn("labelColour") : setLn({ labelColour: c }))} autoLabel="Same as the line" />}
    </div>
  );
}
