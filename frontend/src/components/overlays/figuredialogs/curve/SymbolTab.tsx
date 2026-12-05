// Plot details > Symbol: show symbols, shape, size, fill, edge, opacity and
// the text symbol, over the popup's draft.

import { drawnSeriesStyle } from "../../../../lib/drawnSeriesStyle";
import { PT_EXPORT_HINT } from "../../../../lib/exportPoints";
import { sizeEditPatch, withShapeSize } from "../../../../lib/originSymbolPopup";
import { shownSymbolSize } from "../../../../lib/originSymbolShown";
import { MARKER_SHAPES } from "../../../../lib/markerShapes";
import type { MarkerShape } from "../../../../lib/types";
import SeriesSymbolErrorControls from "../../../Inspector/SeriesSymbolErrorControls";
import { Select } from "../../../primitives";
import { Checkbox } from "../../../primitives/Checkbox";
import { NumberField } from "../../../primitives/NumberField";
import { isClosedShape } from "../../../../lib/symbolPainter";
import type { MarkerInterior } from "../../../../lib/types";
import { tabRow, type CurveTabProps } from "./curveTabProps";
import SymbolShapePicker, { SHAPE_OPTIONS, chosenShape, shapePatch } from "./SymbolShapePicker";

const INSIDES: { value: string; label: string }[] = [
  { value: "", label: "Plain" }, { value: "dot", label: "Dot" }, { value: "plus", label: "Plus" }, { value: "cross", label: "Cross" },
  { value: "hline", label: "Horizontal line" }, { value: "vline", label: "Vertical line" }, { value: "halfleft", label: "Half left" },
  { value: "halfright", label: "Half right" }, { value: "halftop", label: "Half up" }, { value: "halfbottom", label: "Half down" },
];
const shapeLabel = (s: MarkerShape) => MARKER_SHAPES.find((m) => m.value === s)?.label ?? s;

export default function SymbolTab({ channel, style, setSeriesStyle, ctx }: CurveTabProps) {
  const drawn = drawnSeriesStyle(style, ctx.cycle.channels.indexOf(channel), ctx.cycle.channels.length, ctx.cycle.on);
  const autoShape = drawn.autoMarkerShape ? drawn.style.markerShape : undefined;
  const on = style.marker ?? false;
  const closed = isClosedShape(chosenShape(style));
  const texted = !!style.markerText || !!style.markerTextFrom;
  const setSize = (v: string) => {
    if (v.trim() === "") return setSeriesStyle(channel, sizeEditPatch(style, chosenShape(style), undefined));
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0.1) setSeriesStyle(channel, sizeEditPatch(style, chosenShape(style), n));
  };
  // a shape pick re-applies the new shape's Origin ratio to an imported curve's own number (lib/originSymbolPopup.ts)
  const pickShape = (value: string) => setSeriesStyle(channel, withShapeSize(style, value, shapePatch(value)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={tabRow}>
        <Checkbox checked={on} onChange={(c) => setSeriesStyle(channel, { marker: c })}>Show symbols</Checkbox>
        {/* An auto glyph gets its own leading "(auto)" entry, so picking that
            same shape below still stores it explicitly. */}
        <Select
          options={autoShape ? [{ value: "", label: `${shapeLabel(autoShape)} (auto)` }, ...SHAPE_OPTIONS] : SHAPE_OPTIONS}
          aria-label="Symbol shape"
          value={autoShape ? "" : chosenShape(style)}
          disabled={!on}
          title={on ? "Symbol shape" : "Turn on Show symbols to pick a shape"}
          onChange={(e) => {
            if (e.target.value) pickShape(e.target.value);
          }}
        />
        <NumberField
          value={shownSymbolSize(style) != null ? String(shownSymbolSize(style)) : ""} width={44} placeholder="5" unit="pt"
          aria-label="Symbol size" title={PT_EXPORT_HINT} onChange={setSize}
        />
      </div>
      <div style={tabRow}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Edge width</span>
        <NumberField
          value={style.markerEdgeWidth != null ? String(style.markerEdgeWidth) : ""} width={44} placeholder="auto" unit="pt"
          aria-label="Symbol edge width" title="Width of the symbol's edge in points; empty is the automatic 1 pt" disabled={!on}
          onChange={(v) => {
            const n = Number(v);
            if (v.trim() === "") setSeriesStyle(channel, { markerEdgeWidth: undefined });
            else if (Number.isFinite(n) && n >= 0 && n <= 20) setSeriesStyle(channel, { markerEdgeWidth: n });
          }}
        />
      </div>
      <div style={tabRow}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Inside</span>
        <Select
          aria-label="Symbol inside" disabled={!on || !closed || texted}
          title={!on ? "Turn on Show symbols to pick an inside" : texted ? "A text symbol has no inside" : closed ? "What the symbol shows inside, over its Solid or Open fill: the edge color is the second color" : "Only a closed shape has an inside"}
          options={INSIDES} value={style.markerInterior ?? ""}
          onChange={(e) => setSeriesStyle(channel, { markerInterior: (e.target.value || undefined) as MarkerInterior | undefined })}
        />
        {(["X", "Y"] as const).map((axis) => {
          const key = axis === "X" ? "jitterX" : "jitterY";
          return (
            <NumberField
              key={axis} value={style[key] != null ? String(Math.round(style[key]! * 1000) / 10) : ""} width={44} placeholder="0" unit="%"
              aria-label={`Symbol jitter ${axis}`} disabled={!on || texted}
              title={texted ? "A text symbol is not jittered" : `Move each symbol along ${axis} by a fixed random share of the plot, up to this percent (0 to 25); the line and the data stay`}
              onChange={(v) => {
                const n = Number(v);
                if (v.trim() === "" || n === 0) setSeriesStyle(channel, { [key]: undefined });
                else if (Number.isFinite(n) && n > 0 && n <= 25) setSeriesStyle(channel, { [key]: Math.round(n * 10) / 1000 });
              }}
            />
          );
        })}
      </div>
      <SymbolShapePicker value={chosenShape(style)} disabled={!on} onPick={pickShape} />
      <SeriesSymbolErrorControls
        channel={channel} style={style} setSeriesStyle={setSeriesStyle} markers={on} errors={false}
        drawnColor={ctx.drawnColor} parts="symbol"
      />
    </div>
  );
}
