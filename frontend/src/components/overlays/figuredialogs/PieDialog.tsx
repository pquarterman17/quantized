// The pie chart's popup (plan item 59): opened by a double-click on a slice of the
// Pie window's preview, or by its "Pie options..." button. The slice section
// (colour, pull-out in percent of the radius, border colour and width) edits one
// slice; the pie section the start angle, direction, labels (off, on the slice,
// beside it with a line; name, value, percent; digits; the smallest labelled
// share), the legend and the size. All fields edit ONE draft; Apply writes
// `PlotView.pie` and keeps the popup open, OK applies and closes, Cancel keeps
// what was applied; the session is ONE undo step (useApplySession).
// Mounted inside the lazy `FigureDialogs` host, which owns the modal frame.

import { useState } from "react";

import { PIE_DEFAULTS, readPieOptions, withPieSlice, type PieLabelPart, type PieLabelPlace, type PieOptions, type PieSlice } from "../../../lib/pieOptions";
import { useApplySession } from "../../../lib/useApplySession";
import { commitPieOptions } from "../../../store/pieActions";
import { useApp } from "../../../store/useApp";
import { Checkbox } from "../../primitives/Checkbox";
import { Select } from "../../primitives";
import ApplyButtons from "./ApplyButtons";

const PLACES: { value: PieLabelPlace; label: string }[] = [
  { value: "auto", label: "Automatic (percent on a single pie)" },
  { value: "off", label: "Off" },
  { value: "slice", label: "On the slice" },
  { value: "beside", label: "Beside it, with a line" },
];
const PARTS: { id: PieLabelPart; label: string }[] = [
  { id: "name", label: "Name" },
  { id: "value", label: "Value" },
  { id: "percent", label: "Percent" },
];

/** A typed number: `undefined` for blank (the default), `null` for text that is not a number in range. */
function parse(text: string, lo: number, hi: number, int = false): number | undefined | null {
  if (text.trim() === "") return undefined;
  const n = Number(text);
  return Number.isFinite(n) && n >= lo && n <= hi && (!int || Number.isInteger(n)) ? n : null;
}
const txt = (v: number | undefined): string => (v === undefined ? "" : String(v));

function Num({ label, value, set, lo, hi, int, placeholder, unit }: {
  label: string; value: string; set: (v: string) => void; lo: number; hi: number; int?: boolean; placeholder: string; unit?: string;
}) {
  const bad = parse(value, lo, hi, int) === null;
  return (
    <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
      <span style={{ minWidth: 150 }}>{label}</span>
      <input
        type="text"
        className="qz-input qz-num"
        style={{ width: 72, ...(bad ? { borderColor: "var(--danger, #c33)" } : {}) }}
        aria-label={label}
        aria-invalid={bad}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {unit && <span className="qzk-ds-meta">{unit}</span>}
      {bad && <span className="qzk-ds-meta" style={{ color: "var(--danger, #c33)" }}>{lo} to {hi}{int ? ", whole" : ""}</span>}
    </label>
  );
}

export default function PieDialog({ labels, keys, colors, slice, onClose }: {
  /** The slices in order: their names, the key of each one's saved style (`pieKeys`), and the colour each has without an override. */
  labels: string[]; keys: string[]; colors: string[]; slice: number | null; onClose: () => void;
}) {
  const saved = useApp((s) => s.pie);
  const [opts, setOpts] = useState<PieOptions>(() => readPieOptions(saved));
  const [sel, setSel] = useState<number | null>(slice !== null && slice < labels.length ? slice : null);
  const label = sel === null ? null : keys[sel] ?? null;
  const own: PieSlice = (label !== null && opts.slices?.[label]) || {};
  const [pull, setPull] = useState(txt(own.pull));
  const [edgeWidth, setEdgeWidth] = useState(txt(own.edgeWidth));
  const [angle, setAngle] = useState(txt(opts.startAngle));
  const [valueDigits, setValueDigits] = useState(txt(opts.valueDecimals));
  const [percentDigits, setPercentDigits] = useState(txt(opts.percentDecimals));
  const [minPercent, setMinPercent] = useState(txt(opts.minPercent));
  const [size, setSize] = useState(txt(opts.size));

  const fields = {
    startAngle: parse(angle, 0, 360), valueDecimals: parse(valueDigits, 0, 8, true),
    percentDecimals: parse(percentDigits, 0, 6, true), minPercent: parse(minPercent, 0, 100), size: parse(size, 20, 100),
  };
  const sliceFields = { pull: parse(pull, 0, 50), edgeWidth: parse(edgeWidth, 0, 20) };
  const invalid = [...Object.values(fields), ...(label === null ? [] : Object.values(sliceFields))].includes(null);

  /** The draft as options: typed fields in, the slice's fields merged. A blank field is the default. */
  const draft = (): PieOptions => {
    const { startAngle: _a, valueDecimals: _v, percentDecimals: _p, minPercent: _m, size: _s, ...rest } = opts;
    const typed = { startAngle: fields.startAngle, valueDecimals: fields.valueDecimals, percentDecimals: fields.percentDecimals, minPercent: fields.minPercent, size: fields.size };
    const out = { ...rest, ...Object.fromEntries(Object.entries(typed).filter(([, v]) => v !== undefined && v !== null)) } as PieOptions;
    if (label === null) return out;
    const s: PieSlice = { ...own, pull: sliceFields.pull ?? undefined, edgeWidth: sliceFields.edgeWidth ?? undefined };
    return withPieSlice(out, label, Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) as PieSlice);
  };

  const inSession = useApplySession("pie options");
  const apply = () => {
    if (invalid) return;
    const next = draft();
    inSession(() => commitPieOptions(next));
    setOpts(next);
  };
  const editSlice = (patch: Partial<PieSlice>) => {
    if (label === null) return;
    setOpts((o) => withPieSlice(o, label, Object.fromEntries(Object.entries({ ...(o.slices?.[label] ?? {}), ...patch }).filter(([, v]) => v !== undefined)) as PieSlice));
  };
  const parts = opts.labelParts ?? PIE_DEFAULTS.labelParts;
  const toggle = (id: PieLabelPart, on: boolean) => {
    const next = PARTS.map((p) => p.id).filter((p) => (p === id ? on : parts.includes(p)));
    if (next.length) setOpts((o) => ({ ...o, labelParts: next }));
  };
  const swatch = (c: string | undefined, fallback: string) => c ?? fallback;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 380 }}>
      <div className="qzk-field-lbl" style={{ margin: 0 }}>Slice</div>
      <Select
        aria-label="Slice"
        options={[{ value: "", label: "(none: the whole pie)" }, ...labels.map((l, i) => ({ value: String(i), label: l }))]}
        value={sel === null ? "" : String(sel)}
        onChange={(e) => {
          const next = e.target.value === "" ? null : Number(e.target.value);
          if (label !== null && sliceFields.pull !== null && sliceFields.edgeWidth !== null) {
            const pending = { ...own, pull: sliceFields.pull, edgeWidth: sliceFields.edgeWidth };
            setOpts((o) => withPieSlice(o, label, Object.fromEntries(Object.entries(pending).filter(([, v]) => v !== undefined)) as PieSlice));
          }
          setSel(next);
          const s = next === null ? undefined : opts.slices?.[keys[next]];
          setPull(txt(s?.pull)); setEdgeWidth(txt(s?.edgeWidth));
        }}
      />
      {label !== null && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ minWidth: 150 }}>Colour</span>
            <input type="color" aria-label="Slice colour" value={swatch(own.color, colors[sel ?? 0] ?? "#888888")} onChange={(e) => editSlice({ color: e.target.value })} />
          </label>
          <Num label="Pull-out" value={pull} set={setPull} lo={0} hi={50} placeholder="0" unit="% of the radius" />
          <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ minWidth: 150 }}>Border colour</span>
            <input type="color" aria-label="Slice border colour" value={swatch(own.edgeColor, "#ffffff")} onChange={(e) => editSlice({ edgeColor: e.target.value })} />
          </label>
          <Num label="Border width" value={edgeWidth} set={setEdgeWidth} lo={0} hi={20} placeholder="0.8" unit="pt" />
          <button type="button" className="qz-btn qz-ghost" style={{ alignSelf: "flex-start" }} disabled={!Object.keys(own).length && pull === "" && edgeWidth === ""} onClick={() => { setOpts((o) => withPieSlice(o, label, {})); setPull(""); setEdgeWidth(""); }}>
            Reset slice
          </button>
        </div>
      )}
      <div className="qzk-field-lbl" style={{ margin: "6px 0 0" }}>Pie</div>
      <Num label="Start angle" value={angle} set={setAngle} lo={0} hi={360} placeholder={String(PIE_DEFAULTS.startAngle)} unit="degrees, from 3 o'clock" />
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ minWidth: 150 }}>Direction</span>
        <Select aria-label="Direction" options={[{ value: "cw", label: "Clockwise" }, { value: "ccw", label: "Counter-clockwise" }]} value={opts.clockwise === false ? "ccw" : "cw"} onChange={(e) => setOpts((o) => ({ ...o, clockwise: e.target.value === "cw" }))} />
      </label>
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ minWidth: 150 }}>Labels</span>
        <Select aria-label="Labels" options={PLACES} value={opts.labelPlace ?? "auto"} onChange={(e) => setOpts((o) => ({ ...o, labelPlace: e.target.value as PieLabelPlace }))} />
      </label>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 150 }}>Labels say</span>
        {PARTS.map((p) => <Checkbox key={p.id} checked={parts.includes(p.id)} ariaLabel={`Label shows ${p.label.toLowerCase()}`} onChange={(on) => toggle(p.id, on)}>{p.label}</Checkbox>)}
      </div>
      <Num label="Value digits" value={valueDigits} set={setValueDigits} lo={0} hi={8} int placeholder="as is" />
      <Num label="Percent digits" value={percentDigits} set={setPercentDigits} lo={0} hi={6} int placeholder={String(PIE_DEFAULTS.percentDecimals)} />
      <Num label="Smallest labelled slice" value={minPercent} set={setMinPercent} lo={0} hi={100} placeholder={String(PIE_DEFAULTS.minPercent)} unit="%" />
      <Checkbox checked={opts.legend !== false} onChange={(legend) => setOpts((o) => ({ ...o, legend }))}>Legend</Checkbox>
      <Num label="Size" value={size} set={setSize} lo={20} hi={100} placeholder={String(PIE_DEFAULTS.size)} unit="% of the room" />
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons disabled={invalid} onOk={() => { apply(); if (!invalid) onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
