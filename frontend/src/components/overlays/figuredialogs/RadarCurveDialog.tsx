// One radar curve's popup (plan item 59): opened by a double-click on a polygon. Only what the radar draws: colour, width, line
// style and custom dash, symbols (shape, size), and the fill of the polygon. All fields edit ONE draft (`curve/useCurveDraft`);
// Apply writes it through the store's own setters and keeps the popup open, OK applies and closes, Cancel keeps what was applied;
// the session is ONE undo step. Mounted inside the lazy `FigureDialogs` host.

import { useEffect, useRef } from "react";

import { PT_EXPORT_HINT } from "../../../lib/exportPoints";
import { MARKER_SHAPES } from "../../../lib/markerShapes";
import { useApplySession } from "../../../lib/useApplySession";
import type { LineStyle, MarkerShape } from "../../../lib/types";
import { commitCurveDraft } from "../../../store/commitCurveDraft";
import { useApp } from "../../../store/useApp";
import SeriesDashControl from "../../Inspector/SeriesDashControl";
import IconSelect from "../../primitives/IconSelect";
import { symbolOptions } from "../../primitives/iconPictures";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import ApplyButtons from "./ApplyButtons";
import { tabRow } from "./curve/curveTabProps";
import { useCurveContext } from "./curve/useCurveContext";
import { useCurveDraft } from "./curve/useCurveDraft";
import DialogSubject from "./DialogSubject";
import { Button } from "../../primitives/ButtonSelect";

const SHAPE_ICONS = symbolOptions(MARKER_SHAPES);
const PALETTE = [
  ...Array.from({ length: 8 }, (_v, i) => ({ value: `--series-${i + 1}`, title: `Series ${i + 1}` })),
  { value: "#000000", title: "Black" }, { value: "#808080", title: "Gray" }, { value: "#ffffff", title: "White" },
];
const LINES: { value: LineStyle; label: string; ariaLabel: string }[] = [
  { value: "solid", label: "──", ariaLabel: "Solid" }, { value: "dashed", label: "╌╌", ariaLabel: "Dashed" }, { value: "dotted", label: "···", ariaLabel: "Dotted" },
];

/** `fill` false = no polygon fill (the Smith chart's trace has none). */
export default function RadarCurveDialog({ channel, fill = true, onClose }: { channel: number; fill?: boolean; onClose: () => void }) {
  const name = useApp((s) => {
    const ds = s.datasets.find((d) => d.id === s.activeId);
    return s.seriesLabels[channel] ?? ds?.data.labels[channel] ?? `Series ${channel + 1}`;
  });
  const ctx = useCurveContext(channel);
  const { draft, initialErr, setSeriesStyle, reset, applied } = useCurveDraft(channel, ctx.datasetId);
  const style = draft.styles[channel] ?? {};
  const panel = useRef<HTMLDivElement | null>(null);
  useEffect(() => { panel.current?.querySelector<HTMLElement>("input,select,button")?.focus(); }, []);
  const inSession = useApplySession("edit curve");
  const apply = () => {
    inSession(() => commitCurveDraft(channel, ctx.datasetId ?? "", draft, initialErr));
    applied(draft.errCol);
  };
  const custom = style.color && !style.color.startsWith("--") ? style.color : "#8b5cf6";
  const on = style.marker ?? false;
  const line = style.line ?? "solid";
  return (
    <div ref={panel} style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 360 }}>
      <DialogSubject kind="Curve" name={name} />
      <h3 style={{ margin: "4px 0" }}>Color</h3>
      <div style={tabRow}>
        {PALETTE.map((c) => (
          <button
            key={c.value} type="button" title={c.title} aria-label={c.title} aria-pressed={style.color === c.value}
            onClick={() => setSeriesStyle(channel, { color: c.value })}
            style={{ width: 18, height: 18, borderRadius: 3, background: c.value.startsWith("--") ? `var(${c.value})` : c.value, border: style.color === c.value ? "2px solid var(--text)" : "1px solid var(--border)" }}
          />
        ))}
        <input type="color" aria-label="Custom color" title="Custom color" value={custom} onChange={(e) => setSeriesStyle(channel, { color: e.target.value })} style={{ width: 24, height: 22, padding: 0, border: "1px solid var(--border)" }} />
      </div>
      <h3 style={{ margin: "4px 0" }}>Line</h3>
      <div style={tabRow}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Width</span>
        <NumberField
          value={style.width != null ? String(style.width) : ""} width={52} placeholder="1.5" unit="pt" aria-label="Line width" presets="line" title={PT_EXPORT_HINT}
          onChange={(v) => {
            const n = Number(v);
            if (v.trim() === "") setSeriesStyle(channel, { width: undefined });
            else if (Number.isFinite(n) && n > 0) setSeriesStyle(channel, { width: n });
          }}
        />
        <SegmentedControl<LineStyle> options={LINES} aria-label="Line style" value={line === "dashed" || line === "dotted" ? line : "solid"} onChange={(v) => setSeriesStyle(channel, { line: v, dash: style.dash === "origin" ? undefined : style.dash })} />
      </div>
      <SeriesDashControl channel={channel} style={style} drawnLine={line} setSeriesStyle={setSeriesStyle} />
      <h3 style={{ margin: "4px 0" }}>Symbols</h3>
      <div style={tabRow}>
        <Checkbox checked={on} onChange={(c) => setSeriesStyle(channel, { marker: c })}>Show symbols</Checkbox>
        <IconSelect aria-label="Symbol shape" options={SHAPE_ICONS} value={style.markerShape ?? "circle"} disabled={!on} onChange={(v) => setSeriesStyle(channel, { markerShape: v as MarkerShape, markerKind: undefined })} />
        <NumberField
          value={style.markerSize != null ? String(style.markerSize) : ""} width={44} placeholder="5" unit="pt" aria-label="Symbol size" presets="symbol" title={PT_EXPORT_HINT} disabled={!on}
          onChange={(v) => {
            const n = Number(v);
            if (v.trim() === "") setSeriesStyle(channel, { markerSize: undefined });
            else if (Number.isFinite(n) && n >= 0.1) setSeriesStyle(channel, { markerSize: n });
          }}
        />
      </div>
      {fill && <h3 style={{ margin: "4px 0" }}>Fill</h3>}
      {fill && <Checkbox checked={style.fill === "under"} onChange={(c) => setSeriesStyle(channel, { fill: c ? "under" : undefined })}>Fill the polygon (a missing cell leaves a gap)</Checkbox>}
      <div style={{ display: "flex", gap: 6, justifyContent: "space-between", marginTop: 4 }}>
        <Button type="button" variant="ghost" title="Back to the default style (applies on Apply)" onClick={reset}>Reset style</Button>
        <span style={{ display: "flex", gap: 6 }}>
          <ApplyButtons onOk={() => { apply(); onClose(); }} onApply={apply} onCancel={onClose} />
        </span>
      </div>
    </div>
  );
}
