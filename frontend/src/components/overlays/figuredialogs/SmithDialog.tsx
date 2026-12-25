// The Smith chart's popup (plan item 59): opened by a double-click on the chart (off the trace) or the polar toolbar's "Smith options..."
// button. What the two columns hold (R and X in ohm, normalised r and x, S11 real and imaginary part, or the magnitude and angle of
// Gamma), which two columns, the reference impedance Z0, the impedance or admittance grid, the point labels (every n-th point, from
// the X column or another). All fields edit ONE draft; Apply writes `PlotView.chart` and keeps the popup open, OK applies and closes,
// Cancel keeps what was applied; the session is ONE undo step. Mounted inside the lazy `FigureDialogs` host.

import { useEffect, useMemo, useRef, useState } from "react";

import { pieLabelColumns } from "../../../lib/pieLabels";
import { radarChannels } from "../../../lib/radarModel";
import { readSmithOptions, SMITH_Z0, type SmithInput, type SmithOptions } from "../../../lib/smithOptions";
import { smithModel } from "../../../lib/smithModel";
import { useApplySession } from "../../../lib/useApplySession";
import { analysisData } from "../../../lib/rowstate";
import { commitSmithOptions } from "../../../store/smithActions";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import ApplyButtons, { BAD_FIELD } from "./ApplyButtons";
import { Num, parse, txt } from "./NumField";
import DialogSubject from "./DialogSubject";

const INPUTS: { value: SmithInput; label: string }[] = [
  { value: "rx", label: "R and X in ohm, divided by Z0" },
  { value: "norm", label: "r and x, already divided by Z0" },
  { value: "s11", label: "S11: real and imaginary part of \u0393" },
  { value: "mag", label: "\u0393: magnitude and angle" },
];
const ANY = 1e12;
const row = { margin: 0, display: "flex", alignItems: "center", gap: 6 } as const;

export default function SmithDialog({ onClose }: { onClose: () => void }) {
  const saved = useApp((s) => s.chart);
  const showGrid = useApp((s) => s.showGrid);
  const yKeys = useApp((s) => s.yKeys);
  const seriesLabels = useApp((s) => s.seriesLabels);
  const rowRange = useApp((s) => s.rowRange);
  const active = useActiveDataset();
  const [opts, setOpts] = useState<SmithOptions>(() => readSmithOptions(saved));
  const [grid, setGrid] = useState(showGrid);
  const [z0, setZ0] = useState(txt(opts.z0));
  const [every, setEvery] = useState(txt(opts.labelEvery));

  const data = useMemo(() => analysisData(active ?? null), [active]);
  const channels = useMemo(() => (data ? radarChannels(data, yKeys) : []), [data, yKeys]);
  const shown = useMemo(() => smithModel(active ?? null, yKeys, seriesLabels, { kind: "smith", ...opts }, rowRange), [active, yKeys, seriesLabels, opts, rowRange]);
  const labelCols = useMemo(() => (data ? pieLabelColumns(data) : []), [data]);
  const colOptions = (data?.labels ?? []).map((l, i) => ({ value: String(i), label: l })).filter((c) => channels.includes(Number(c.value)));
  const a = shown.cols[0], b = shown.cols[1];
  const v = { z0: parse(z0, 1e-12, ANY), every: parse(every, 1, 1000, true) };
  const invalid = Object.values(v).includes(null);

  const draft = (): SmithOptions => {
    const { z0: _z, labelEvery: _e, ...rest } = opts;
    return readSmithOptions({ ...rest, ...(v.z0 != null ? { z0: v.z0 } : {}), ...(v.every != null ? { labelEvery: v.every } : {}) });
  };
  const inSession = useApplySession("smith options");
  const apply = () => {
    if (invalid) return;
    const next = draft();
    inSession(() => commitSmithOptions(next, grid));
    setOpts(next);
  };
  const first = useRef<HTMLDivElement | null>(null);
  useEffect(() => { first.current?.querySelector<HTMLElement>("input,select")?.focus(); }, []);
  const set = (p: Partial<SmithOptions>) => setOpts((o) => ({ ...o, ...p }));
  const input = opts.input ?? "rx";

  return (
    <div ref={first} style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 400 }}>
      <div className="qzk-field-lbl" style={{ margin: 0 }}>Data</div>
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>The two columns hold</span>
        <Select aria-label="The two columns hold" options={INPUTS} value={input} onChange={(e) => set({ input: e.target.value === "rx" ? undefined : (e.target.value as SmithOptions["input"]), radians: undefined })} />
      </label>
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>First column</span>
        <Select aria-label="First column" options={colOptions} value={String(a)} onChange={(e) => set({ cols: [Number(e.target.value), b === Number(e.target.value) ? a : b] })} />
      </label>
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>Second column</span>
        <Select aria-label="Second column" options={colOptions} value={String(b)} onChange={(e) => set({ cols: [a === Number(e.target.value) ? b : a, Number(e.target.value)] })} />
      </label>
      {input === "mag" && (
        <label className="qzk-field-lbl" style={row}>
          <span style={{ minWidth: 150 }}>Angle in</span>
          <Select aria-label="Angle in" options={[{ value: "deg", label: "Degrees" }, { value: "rad", label: "Radians" }]} value={opts.radians ? "rad" : "deg"} onChange={(e) => set({ radians: e.target.value === "rad" ? true : undefined })} />
        </label>
      )}
      <Num label="Reference impedance Z0" value={input === "rx" ? z0 : ""} set={setZ0} lo={1e-12} hi={ANY} placeholder={input === "rx" ? String(SMITH_Z0) : "not used"} unit="ohm" hint="a number above 0" />
      <DialogSubject name={shown.caption} />
      <div className="qzk-field-lbl" style={{ margin: "6px 0 0" }}>Grid</div>
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>Grid</span>
        <Select aria-label="Grid kind" options={[{ value: "z", label: "Impedance (z)" }, { value: "y", label: "Admittance (y)" }]} value={opts.admittance ? "y" : "z"} onChange={(e) => set({ admittance: e.target.value === "y" ? true : undefined })} />
      </label>
      <Checkbox checked={grid} onChange={setGrid}>Grid</Checkbox>
      <div className="qzk-field-lbl" style={{ margin: "6px 0 0" }}>Point labels</div>
      <Num label="Label every" value={every} set={setEvery} lo={1} hi={1000} int placeholder="none" unit="th point" />
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>Labels from</span>
        <Select aria-label="Labels from" options={[{ value: "-1", label: "X column" }, ...labelCols.filter((c) => c.index !== -1).map((c) => ({ value: String(c.index), label: c.label }))]} value={String(opts.labels ?? -1)} onChange={(e) => set({ labels: Number(e.target.value) })} />
      </label>
      {shown.refusal && <div className="qzk-ds-meta" style={{ color: "var(--danger, #c33)" }}>{shown.refusal}</div>}
      {shown.outside > 0 && <div className="qzk-ds-meta" style={{ color: "var(--danger, #c33)" }}>{shown.note}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons disabledReason={invalid && BAD_FIELD} onOk={() => { apply(); if (!invalid) onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
