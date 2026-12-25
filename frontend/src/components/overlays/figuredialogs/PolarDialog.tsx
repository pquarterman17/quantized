// The polar plot's popup (plan item 59): opened by a double-click on the angle ring (the angle's section) or inside the circle (the
// radius's), or by the polar toolbar's "Polar options..." button. Angle: the direction it grows, where zero stands, the step between
// spokes, the grid. Radius: the value at the centre (may be negative), the value at the rim, the step between rings, a log scale,
// where the radius labels stand. All fields edit ONE draft; Apply writes `PlotView.polar` and keeps the popup open, OK applies and
// closes, Cancel keeps what was applied; the session is ONE undo step (useApplySession).
// Mounted inside the lazy `FigureDialogs` host, which owns the modal frame.

import { useEffect, useMemo, useRef, useState } from "react";

import { polarChannels, polarRadialRange } from "../../../lib/polar";
import { readPolarOptions, resolvePolar, type PolarOptions } from "../../../lib/polarOptions";
import { polarView } from "../../../lib/polarRows";
import { useApplySession } from "../../../lib/useApplySession";
import { commitPolarOptions } from "../../../store/polarActions";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import ApplyButtons, { BAD_FIELD } from "./ApplyButtons";
import { Num, parse, txt } from "./NumField";

const ZERO_AT = [
  { value: "0", label: "Right (3 o'clock)" },
  { value: "90", label: "Top (12 o'clock)" },
  { value: "180", label: "Left (9 o'clock)" },
  { value: "270", label: "Bottom (6 o'clock)" },
  { value: "other", label: "Another angle" },
];
const LABEL_AT = [
  { value: "90", label: "Top" }, { value: "45", label: "Upper right" }, { value: "0", label: "Right" },
  { value: "315", label: "Lower right" }, { value: "270", label: "Bottom" }, { value: "225", label: "Lower left" },
  { value: "180", label: "Left" }, { value: "135", label: "Upper left" }, { value: "off", label: "None" },
];
const UNITS = [{ value: "deg", label: "Degrees" }, { value: "rad", label: "Radians" }];
const ANY = 1e12;
const WHOLE = "a number";

export default function PolarDialog({ part, onClose }: { part: "angle" | "radius"; onClose: () => void }) {
  const saved = useApp((s) => s.polar);
  const showGrid = useApp((s) => s.showGrid);
  const yKeys = useApp((s) => s.yKeys);
  const rowRange = useApp((s) => s.rowRange);
  const active = useActiveDataset();
  const [opts, setOpts] = useState<PolarOptions>(() => readPolarOptions(saved));
  const [grid, setGrid] = useState(showGrid);
  const [zeroOther, setZeroOther] = useState(() => opts.zero !== undefined && ![90, 180, 270].includes(opts.zero));
  const [zero, setZero] = useState(txt(opts.zero));
  const [step, setStep] = useState(txt(opts.step));
  const [from, setFrom] = useState(txt(opts.rFrom));
  const [to, setTo] = useState(txt(opts.rTo));
  const [rStep, setRStep] = useState(txt(opts.rStep));

  // The data's own radial range: what "blank" means, and what a log scale can start from.
  const auto = useMemo(() => {
    const { data: d, filled } = polarView(active ?? null, rowRange);
    return d ? polarRadialRange(d.values, polarChannels(yKeys, d.labels.length), filled) : ([0, 1] as const);
  }, [active, yKeys, rowRange]);

  const v = { zero: parse(zero, 0, 359.999999), step: parse(step, 0.001, 360), from: parse(from, -ANY, ANY), to: parse(to, -ANY, ANY), rStep: parse(rStep, 1e-12, ANY) };
  const centre = v.from ?? auto[0];
  const rimBad = v.to !== undefined && v.to !== null && !(v.to > centre);
  const logBad = opts.rLog === true && !(centre > 0);
  const invalid = Object.values(v).includes(null) || rimBad || logBad;

  /** The draft as options: the typed fields in, a blank field is the default. */
  const draft = (): PolarOptions => {
    const { zero: _z, step: _s, rFrom: _f, rTo: _t, rStep: _r, ...rest } = opts;
    const typed: PolarOptions = {};
    if (zeroOther && v.zero != null) typed.zero = v.zero;
    else if (!zeroOther && opts.zero !== undefined) typed.zero = opts.zero;
    if (v.step != null) typed.step = v.step;
    if (v.from != null) typed.rFrom = v.from;
    if (v.to != null) typed.rTo = v.to;
    if (v.rStep != null) typed.rStep = v.rStep;
    return readPolarOptions({ ...rest, ...typed });
  };

  const inSession = useApplySession("polar options");
  const apply = () => {
    if (invalid) return;
    const next = draft();
    inSession(() => commitPolarOptions(next, grid));
    setOpts(next);
  };

  const first = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    first.current?.querySelector<HTMLElement>("input,select")?.focus();
  }, []);
  const shown = resolvePolar(draft(), auto);
  const zeroValue = zeroOther ? "other" : String(opts.zero ?? 0);

  const angle = (
    <div ref={part === "angle" ? first : undefined} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="qzk-field-lbl" style={{ margin: 0 }}>Angle</div>
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ minWidth: 150 }}>Direction</span>
        <Select aria-label="Direction" options={[{ value: "ccw", label: "Counter-clockwise" }, { value: "cw", label: "Clockwise" }]} value={opts.clockwise ? "cw" : "ccw"} onChange={(e) => setOpts((o) => ({ ...o, clockwise: e.target.value === "cw" }))} />
      </label>
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ minWidth: 150 }}>Zero stands at</span>
        <Select
          aria-label="Zero stands at"
          options={ZERO_AT}
          value={zeroValue}
          onChange={(e) => {
            if (e.target.value === "other") { setZeroOther(true); return; }
            setZeroOther(false);
            setZero("");
            setOpts((o) => ({ ...o, zero: Number(e.target.value) }));
          }}
        />
      </label>
      {zeroOther && <Num label="Zero angle" value={zero} set={setZero} lo={0} hi={359.999999} placeholder="0" unit="degrees, from 3 o'clock" />}
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ minWidth: 150 }}>Angle column in</span>
        <Select aria-label="Angle column in" options={UNITS} value={opts.unit ?? "deg"} onChange={(e) => setOpts((o) => ({ ...o, unit: e.target.value === "rad" ? "rad" : undefined }))} />
      </label>
      {opts.unit !== "rad" && /^rad/i.test(String(active?.data.metadata?.x_column_unit ?? "").trim()) && (
        <div className="qzk-ds-meta">The angle column's unit is rad: choose Radians if its values are radians.</div>
      )}
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ minWidth: 150 }}>Label angles in</span>
        <Select aria-label="Label angles in" options={UNITS} value={opts.labelUnit ?? "deg"} onChange={(e) => setOpts((o) => ({ ...o, labelUnit: e.target.value === "rad" ? "rad" : undefined }))} />
      </label>
      <Num label="Angle step" value={step} set={setStep} lo={0.001} hi={360} placeholder="45" unit="degrees" />
      <Checkbox checked={grid} onChange={setGrid}>Grid</Checkbox>
    </div>
  );
  const radius = (
    <div ref={part === "radius" ? first : undefined} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="qzk-field-lbl" style={{ margin: 0 }}>Radius</div>
      <Num label="Radius at the centre" value={from} set={setFrom} lo={-ANY} hi={ANY} placeholder={String(Number(auto[0].toPrecision(6)))} hint={WHOLE} />
      <Num label="Radius at the rim" value={to} set={setTo} lo={-ANY} hi={ANY} placeholder={String(Number(auto[1].toPrecision(6)))} hint={WHOLE} />
      {rimBad && <div className="qzk-ds-meta" style={{ color: "var(--danger, #c33)" }}>The rim must be larger than the centre.</div>}
      <Num label="Ring step" value={rStep} set={setRStep} lo={1e-12} hi={ANY} placeholder="round numbers" hint="a number above 0" />
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ minWidth: 150 }}>Scale</span>
        <Select aria-label="Scale" options={[{ value: "linear", label: "Linear" }, { value: "log", label: "Logarithmic" }]} value={opts.rLog ? "log" : "linear"} onChange={(e) => setOpts((o) => ({ ...o, rLog: e.target.value === "log" }))} />
      </label>
      {logBad && <div className="qzk-ds-meta" style={{ color: "var(--danger, #c33)" }}>A logarithmic radius needs a centre above 0.</div>}
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ minWidth: 150 }}>Radius labels</span>
        <Select aria-label="Radius labels" options={LABEL_AT} value={String(opts.rLabelAt ?? 90)} onChange={(e) => setOpts((o) => ({ ...o, rLabelAt: e.target.value === "off" ? "off" : Number(e.target.value) }))} />
      </label>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 380 }}>
      {part === "angle" ? <>{angle}{radius}</> : <>{radius}{angle}</>}
      <div className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>
        {`Zero stands at ${shown.zero}°, the angle grows ${shown.sign === 1 ? "counter-clockwise" : "clockwise"}, the radius runs from ${Number(shown.rFrom.toPrecision(6))} to ${Number(shown.rTo.toPrecision(6))}.`}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons disabledReason={invalid && BAD_FIELD} onOk={() => { apply(); if (!invalid) onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
