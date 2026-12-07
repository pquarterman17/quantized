// The shape of a symbol as a PICTURE dropdown (plan item 55, audit C14): the eight older glyphs and Origin's other seven,
// drawn from the outlines the canvas and the export use (`lib/markers.markerSubpaths`, `lib/symbolGeometry`).

import { MARKER_SHAPES } from "../../../../lib/markerShapes";
import { KIND_FALLBACK, KIND_NAMES, KIND_OUTLINE, validKind } from "../../../../lib/symbolGeometry";
import IconSelect from "../../../primitives/IconSelect";
import { symbolOptions } from "../../../primitives/iconPictures";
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

const OPTIONS = symbolOptions(SHAPE_OPTIONS);

interface Props {
  value: string;
  disabled?: boolean;
  /** The glyph the automatic cycle draws: it gets its own leading "(auto)" entry, so picking the same shape stores it explicitly. */
  autoLabel?: string;
  title?: string;
  onPick: (value: string) => void;
}

export default function SymbolShapePicker({ value, disabled, autoLabel, title, onPick }: Props) {
  const options = autoLabel ? [{ value: "", label: autoLabel, icon: null }, ...OPTIONS] : OPTIONS;
  return <IconSelect aria-label="Symbol shape" options={options} value={autoLabel ? "" : value} disabled={disabled} title={title} onChange={(v) => v && onPick(v)} />;
}
