// The shapes of a symbol as PICTURES (plan item 55, audit C14): the eight older glyphs and Origin's other seven,
// drawn from the outlines the canvas and the export use (`lib/markers.markerSubpaths`, `lib/symbolGeometry`).

import { markerSubpaths } from "../../../../lib/markers";
import { MARKER_SHAPES } from "../../../../lib/markerShapes";
import { KIND_FALLBACK, KIND_NAMES, KIND_OUTLINE, isOpenKind, validKind } from "../../../../lib/symbolGeometry";
import type { MarkerKind, MarkerShape, SeriesStyle } from "../../../../lib/types";

export type ShapeChoice = { shape: MarkerShape; kind?: undefined } | { kind: MarkerKind; shape: MarkerShape };

/** Every shape the popup offers, in one list: value is the older shape's name or the kind's. */
export const SHAPE_OPTIONS: { value: string; label: string }[] = [
  ...MARKER_SHAPES,
  ...(Object.keys(KIND_OUTLINE) as MarkerKind[]).map((k) => ({ value: k, label: KIND_NAMES[k] })),
];

/** The patch for choosing `value`: a kind also stores its older glyph, an older shape clears the kind. */
export const shapePatch = (value: string): Partial<SeriesStyle> =>
  validKind(value) ? { markerKind: value, markerShape: KIND_FALLBACK[value] } : { markerShape: value as MarkerShape, markerKind: undefined };

/** The shape a style draws now: its kind when it has a valid one, else its glyph (default circle). */
export const chosenShape = (style: SeriesStyle): string => (validKind(style.markerKind) ? style.markerKind : (style.markerShape ?? "circle"));

const R = 7;
const C = 10;
const pts = (sub: [number, number][]) => sub.map(([x, y]) => `${x},${y}`).join(" ");

/** The SVG of one choice, 20 x 20. */
function Swatch({ value }: { value: string }) {
  const common = { stroke: "currentColor", strokeWidth: 1.4, strokeLinejoin: "round" as const };
  if (validKind(value)) {
    const sub = KIND_OUTLINE[value].map(([x, y]): [number, number] => [C + x * R, C + y * R]);
    return isOpenKind(value) ? <polyline points={pts(sub)} fill="none" {...common} /> : <polygon points={pts(sub)} fill="currentColor" {...common} />;
  }
  const shape = value as MarkerShape;
  if (shape === "circle") return <circle cx={C} cy={C} r={R} fill="currentColor" {...common} />;
  const subs = markerSubpaths(shape, C, C, R);
  const closed = shape === "square" || shape === "triangle" || shape === "downtriangle" || shape === "diamond";
  return <>{subs.map((s, i) => (closed ? <polygon key={i} points={pts(s)} fill="currentColor" {...common} /> : <polyline key={i} points={pts(s)} fill="none" {...common} />))}</>;
}

interface Props {
  value: string;
  disabled?: boolean;
  onPick: (value: string) => void;
}

export default function SymbolShapePicker({ value, disabled, onPick }: Props) {
  return (
    <div role="radiogroup" aria-label="Symbol shapes" style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
      {SHAPE_OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          aria-label={`${o.label.replace(/^\S+ /, "")} symbol`}
          title={o.label.replace(/^\S+ /, "")}
          disabled={disabled}
          className="qz-btn"
          style={{ width: 28, height: 28, padding: 3, outline: value === o.value ? "2px solid var(--accent)" : undefined }}
          onClick={() => onPick(o.value)}
        >
          <svg viewBox="0 0 20 20" width={20} height={20} aria-hidden="true"><Swatch value={o.value} /></svg>
        </button>
      ))}
    </div>
  );
}
