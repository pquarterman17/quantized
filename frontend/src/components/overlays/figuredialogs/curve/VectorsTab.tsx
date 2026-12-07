// Plot details > Vectors (plan item 55, Origin's XYXY and XYAM vector plots): the curve is drawn as arrows from its (X, Y) points.
// XYXY takes the end point's columns; XYAM an angle and a magnitude column (the angle counter-clockwise from +X; in "screen" space the
// arrow is `magnitude x factor` POINTS long whatever the axes, Origin's rule, in "data" space a displacement in data units). The
// look: line width, head shape, length and width in points, filled or open, colour by the curve or by a column. All of it is the
// popup's draft (`SeriesStyle.vectors`); `lib/uplotVectors.ts` draws it, `calc/figure_vectors.py` exports it.
import type { SizePresetKind } from "../../../../lib/sizePresets";
import { useApp } from "../../../../store/useApp";
import { readVectors } from "../../../../lib/vectorGeometry";
import type { VectorSpec } from "../../../../lib/types";
import BufferedNumberField from "../../../primitives/BufferedNumberField";
import { Checkbox } from "../../../primitives/Checkbox";
import { Select } from "../../../primitives";
import IconSelect from "../../../primitives/IconSelect";
import { headOptions } from "../../../primitives/iconPictures";
import { tabRow, type CurveTabProps } from "./curveTabProps";

const FORMS = [{ value: "xyxy", label: "XYXY: end X and end Y columns" }, { value: "xyam", label: "XYAM: angle and magnitude columns" }];
const HEADS = [{ value: "tri", label: "Arrow" }, { value: "bar", label: "Bar" }, { value: "sq", label: "Square" }, { value: "ci", label: "Circle" }, { value: "di", label: "Diamond" }];
const ANCHORS = [{ value: "start", label: "Start at the point" }, { value: "centre", label: "Centre on the point" }, { value: "end", label: "End at the point" }];
const CMAPS = ["viridis", "magma", "gray", "rdbu"].map((v) => ({ value: v, label: v }));

export default function VectorsTab({ channel, style, setSeriesStyle, ctx }: CurveTabProps) {
  const xKey = useApp((s) => s.xKey);
  const y2 = useApp((s) => !!s.y2Keys?.includes(channel) || channel in (s.yAxisOf ?? {}));
  const exchanged = useApp((s) => s.exchangeXY);
  const reason = exchanged ? "Arrows need the X and Y axes in their own places (Exchange X-Y is on)."
    : y2 ? "Arrows are drawn on the first Y axis; this curve is on another one."
    : style.bars || style.stack || style.hist ? "A bar, stack or histogram curve cannot be drawn as arrows." : null;
  const cols = ctx.labels.map((label, j) => ({ label: label || `col ${j + 1}`, j })).filter(({ j }) => j !== channel && j !== xKey);
  const v: VectorSpec | undefined = style.vectors;
  const look = readVectors(style);
  const set = (patch: Partial<VectorSpec>) => v && setSeriesStyle(channel, { vectors: { ...v, ...patch } });
  const colOpts = (value: number | undefined, label: string) => [
    ...(value === undefined || !cols.some(({ j }) => j === value) ? [{ value: "", label: `${label}: choose` }] : []),
    ...cols.map(({ label: l, j }) => ({ value: String(j), label: `${label}: ${l}` })),
  ];
  const pick = (key: "x2" | "y2" | "angle" | "mag", label: string) => (
    <Select aria-label={label} options={colOpts(v?.[key], label)} value={v?.[key] === undefined ? "" : String(v[key])} onChange={(e) => e.target.value !== "" && set({ [key]: Number(e.target.value) })} />
  );
  const enable = (on: boolean) => {
    if (!on) return setSeriesStyle(channel, { vectors: undefined });
    const [a, b] = cols;
    if (a && b) setSeriesStyle(channel, { vectors: { form: "xyxy", x2: a.j, y2: b.j } });
  };
  const num = (key: "width" | "headLen" | "headWid", label: string, lo: number, hi: number, ph: number, presets?: SizePresetKind) => (
    <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
      <span style={{ minWidth: 90 }}>{label}</span>
      <BufferedNumberField aria-label={label} presets={presets} width={52} min={lo} max={hi} placeholder={String(ph)} value={v?.[key]} onValue={(n) => set({ [key]: n })} />
      <span>pt</span>
    </label>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <Checkbox checked={!!v} disabled={!!reason || (!v && cols.length < 2)} onChange={enable}>Draw this curve as arrows</Checkbox>
      {reason && <div className="qzk-ds-meta">{reason}</div>}
      {!reason && !v && cols.length < 2 && <div className="qzk-ds-meta">Arrows need two more columns besides this curve and X.</div>}
      {v && !reason && (
        <>
          <Select aria-label="Vector form" options={FORMS} value={v.form} onChange={(e) => { const { x2: _a, y2: _b, angle: _c, mag: _d, ...keep } = v; void [_a, _b, _c, _d]; setSeriesStyle(channel, { vectors: { ...keep, form: e.target.value as VectorSpec["form"] } }); }} />
          <div style={tabRow}>
            {v.form === "xyxy" ? <>{pick("x2", "End X")}{pick("y2", "End Y")}</> : <>{pick("angle", "Angle")}{pick("mag", "Magnitude")}</>}
          </div>
          {!look && <div className="qzk-ds-meta">Choose the columns to draw the arrows.</div>}
          {v.form === "xyam" && (
            <>
              <div style={tabRow}>
                <Select aria-label="Angle unit" options={[{ value: "deg", label: "Degrees" }, { value: "rad", label: "Radians" }]} value={v.unit ?? "deg"} onChange={(e) => set({ unit: e.target.value as "deg" | "rad" })} />
                <Select aria-label="Arrow length is" options={[{ value: "screen", label: "In points on the page" }, { value: "data", label: "In data units" }]} value={v.space ?? "screen"} onChange={(e) => set({ space: e.target.value as "screen" | "data", ...(e.target.value === "data" && v.factor === "auto" ? { factor: 1 } : {}) })} />
                <Select aria-label="Anchor" options={ANCHORS} value={v.anchor ?? "start"} onChange={(e) => set({ anchor: e.target.value as VectorSpec["anchor"] })} />
              </div>
              <div style={tabRow}>
                <Checkbox checked={look?.factor === "auto"} disabled={(v.space ?? "screen") === "data"} onChange={(c) => set({ factor: c ? "auto" : 1 })}>Automatic factor (longest arrow 40 pt)</Checkbox>
                {look?.factor !== "auto" && (
                  <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
                    <span>Factor</span>
                    <BufferedNumberField aria-label="Magnitude factor" width={64} required min={1e-12} max={1e12} value={typeof v.factor === "number" ? v.factor : 1} onValue={(n) => n !== undefined && set({ factor: n })} />
                  </label>
                )}
              </div>
            </>
          )}
          <div style={tabRow}>{num("width", "Line width", 0.25, 20, 1.5, "line")}{num("headLen", "Head length", 1, 60, 9, "tick")}{num("headWid", "Head width", 1, 60, 6, "tick")}</div>
          <div style={tabRow}>
            <IconSelect aria-label="Head shape" options={headOptions(HEADS)} value={v.head ?? "tri"} onChange={(h) => set({ head: h as VectorSpec["head"] })} />
            <Checkbox checked={!!v.open} onChange={(c) => set({ open: c || undefined })}>Open head</Checkbox>
          </div>
          <div style={tabRow}>
            <Select aria-label="Arrow colour" options={[{ value: "", label: "Colour: the curve's" }, ...cols.map(({ label, j }) => ({ value: String(j), label: `Colour by: ${label}` }))]} value={v.colorBy === undefined ? "" : String(v.colorBy)} onChange={(e) => set({ colorBy: e.target.value === "" ? undefined : Number(e.target.value) })} />
            {v.colorBy !== undefined && <Select aria-label="Colour map" options={CMAPS} value={v.cmap ?? "viridis"} onChange={(e) => set({ cmap: e.target.value as VectorSpec["cmap"] })} />}
          </div>
        </>
      )}
    </div>
  );
}
