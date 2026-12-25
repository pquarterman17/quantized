// The radar chart's popup (plan item 59): opened by a double-click on the chart (off a polygon) or by the polar toolbar's "Radar
// options..." button. Orientation (direction, where the first spoke stands), scale (one for all spokes, or one per spoke), the shared
// range, the rings, the column the spoke names come from, the tick labels, the grid. All fields edit ONE draft; Apply writes
// `PlotView.chart` and keeps the popup open, OK applies and closes, Cancel keeps what was applied; the session is ONE undo step.
// Mounted inside the lazy `FigureDialogs` host.

import { useEffect, useMemo, useRef, useState } from "react";

import { pieLabelColumns } from "../../../lib/pieLabels";
import { readRadarOptions, type RadarOptions } from "../../../lib/radarOptions";
import { radarModel } from "../../../lib/radarModel";
import { useApplySession } from "../../../lib/useApplySession";
import { commitRadarOptions } from "../../../store/radarActions";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import ApplyButtons, { BAD_FIELD } from "./ApplyButtons";
import { Num, parse, txt } from "./NumField";

const START = [
  { value: "90", label: "Top (12 o'clock)" }, { value: "0", label: "Right (3 o'clock)" },
  { value: "270", label: "Bottom (6 o'clock)" }, { value: "180", label: "Left (9 o'clock)" }, { value: "other", label: "Another angle" },
];
const ANY = 1e12;
const row = { margin: 0, display: "flex", alignItems: "center", gap: 6 } as const;

export default function RadarDialog({ onClose }: { onClose: () => void }) {
  const saved = useApp((s) => s.chart);
  const showGrid = useApp((s) => s.showGrid);
  const yKeys = useApp((s) => s.yKeys);
  const seriesLabels = useApp((s) => s.seriesLabels);
  const rowRange = useApp((s) => s.rowRange);
  const active = useActiveDataset();
  const [opts, setOpts] = useState<RadarOptions>(() => readRadarOptions(saved));
  const [grid, setGrid] = useState(showGrid);
  const [startOther, setStartOther] = useState(() => opts.start !== undefined && ![0, 180, 270].includes(opts.start));
  const [start, setStart] = useState(txt(opts.start));
  const [from, setFrom] = useState(txt(opts.rFrom));
  const [to, setTo] = useState(txt(opts.rTo));

  // The sheet as the chart reads it (analysis rows): its columns offer the names, its range is what a blank field means.
  const auto = useMemo(() => radarModel(active ?? null, yKeys, seriesLabels, { kind: "radar", ...opts, rFrom: undefined, rTo: undefined }, rowRange), [active, yKeys, seriesLabels, opts, rowRange]);
  const columns = useMemo(() => (auto.data ? pieLabelColumns(auto.data) : []), [auto.data]);
  const own = opts.scale === "own";
  const v = { start: parse(start, 0, 359.999999), from: parse(from, -ANY, ANY), to: parse(to, -ANY, ANY) };
  const lo = auto.g.scales[0]?.from ?? 0, hi = auto.g.scales[0]?.to ?? 1;
  const rimBad = !own && v.to != null && !((v.from ?? lo) < v.to);
  const invalid = Object.values(v).includes(null) || rimBad;

  const draft = (): RadarOptions => {
    const { start: _s, rFrom: _f, rTo: _t, ...rest } = opts;
    const typed: RadarOptions = {};
    if (startOther && v.start != null) typed.start = v.start;
    else if (!startOther && opts.start !== undefined) typed.start = opts.start;
    if (!own && v.from != null) typed.rFrom = v.from;
    if (!own && v.to != null) typed.rTo = v.to;
    return readRadarOptions({ ...rest, ...typed });
  };
  const inSession = useApplySession("radar options");
  const apply = () => {
    if (invalid) return;
    const next = draft();
    inSession(() => commitRadarOptions(next, grid));
    setOpts(next);
  };
  const first = useRef<HTMLDivElement | null>(null);
  useEffect(() => { first.current?.querySelector<HTMLElement>("input,select")?.focus(); }, []);
  const set = (p: Partial<RadarOptions>) => setOpts((o) => ({ ...o, ...p }));

  return (
    <div ref={first} style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 380 }}>
      <div className="qzk-field-lbl" style={{ margin: 0 }}>Spokes</div>
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>Names from</span>
        <Select aria-label="Spoke names from" options={[{ value: "", label: "Automatic" }, ...columns.map((c) => ({ value: String(c.index), label: c.label }))]} value={opts.labels === undefined ? "" : String(opts.labels)} onChange={(e) => set({ labels: e.target.value === "" ? undefined : Number(e.target.value) })} />
      </label>
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>Direction</span>
        <Select aria-label="Direction" options={[{ value: "cw", label: "Clockwise" }, { value: "ccw", label: "Counter-clockwise" }]} value={opts.counterClockwise ? "ccw" : "cw"} onChange={(e) => set({ counterClockwise: e.target.value === "ccw" ? true : undefined })} />
      </label>
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>First spoke at</span>
        <Select
          aria-label="First spoke at" options={START} value={startOther ? "other" : String(opts.start ?? 90)}
          onChange={(e) => {
            if (e.target.value === "other") { setStartOther(true); return; }
            setStartOther(false); setStart("");
            set({ start: Number(e.target.value) });
          }}
        />
      </label>
      {startOther && <Num label="First spoke angle" value={start} set={setStart} lo={0} hi={359.999999} placeholder="90" unit="degrees, from 3 o'clock" />}
      <div className="qzk-field-lbl" style={{ margin: "6px 0 0" }}>Scale</div>
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>Scale</span>
        <Select aria-label="Scale" options={[{ value: "shared", label: "One scale for every spoke" }, { value: "own", label: "Each spoke has its own" }]} value={own ? "own" : "shared"} onChange={(e) => set({ scale: e.target.value === "own" ? "own" : undefined })} />
      </label>
      <Num label="Value at the centre" value={own ? "" : from} set={setFrom} lo={-ANY} hi={ANY} placeholder={own ? "own range" : String(lo)} hint="a number" />
      <Num label="Value at the rim" value={own ? "" : to} set={setTo} lo={-ANY} hi={ANY} placeholder={own ? "own range" : String(hi)} hint="a number" />
      {own && <div className="qzk-ds-meta">Each spoke runs from its own lowest to its own highest value, so its ring labels are its own.</div>}
      {rimBad && <div className="qzk-ds-meta" style={{ color: "var(--danger, #c33)" }}>The rim must be larger than the centre.</div>}
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>Rings</span>
        <Select aria-label="Rings" options={Array.from({ length: 20 }, (_x, i) => ({ value: String(i + 1), label: String(i + 1) }))} value={String(opts.rings ?? 5)} onChange={(e) => set({ rings: Number(e.target.value) })} />
      </label>
      <label className="qzk-field-lbl" style={row}>
        <span style={{ minWidth: 150 }}>Tick labels</span>
        <Select aria-label="Tick labels" options={[{ value: "", label: own ? "On every spoke" : "On the first spoke" }, ...(own ? [] : [{ value: "all", label: "On every spoke" }]), { value: "off", label: "None" }]} value={opts.tickLabels ?? ""} onChange={(e) => set({ tickLabels: e.target.value === "" ? undefined : (e.target.value as "all" | "off") })} />
      </label>
      <Checkbox checked={grid} onChange={setGrid}>Grid</Checkbox>
      {auto.refusal && <div className="qzk-ds-meta" style={{ color: "var(--danger, #c33)" }}>{auto.refusal}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons disabledReason={invalid && BAD_FIELD} onOk={() => { apply(); if (!invalid) onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
