// The FigureOverrides classifications for workspaceForwardCompat.ts: the export-request object persisted in figure
// documents (publication deltas, templates), and the wire elements and nested objects inside it. Split out of
// workspaceForwardCompat.ts for the .ts size ceiling; read that file's header for what each class means and how to
// extend a map. CLASSIFICATIONS there lists every map below, so the test's ratchet still sees them.

import type { FigureOverrides } from "./figureOverrides";
import type { Annotation, ReferenceStick } from "./types";
import type { V034Class } from "./workspaceForwardCompat";

type Classify<T> = Record<keyof T, V034Class>;
const V = "v034" as const;
const K = "kept-by-034" as const;

// The export-request object persisted in figure documents (publication deltas,
// templates). `layers` is wire-only: sanitizeFigureOverrides never persists it.
export type OvList<K extends keyof FigureOverrides> = NonNullable<FigureOverrides[K]> extends readonly (infer E)[] ? E : NonNullable<FigureOverrides[K]>;
// The wire elements inside an overrides object (snake_case, no ids). Same story.
export const OVERRIDE_SHAPE: Classify<OvList<"shapes">> = {
  kind: V, x1: V, y1: V, x2: V, y2: V, anchor: V, stroke: V, fill: V, opacity: V, width: V, dash: V,
  x3: K, y3: K, length: K, orient: K, text: K, triangle: K, arc: K, // see SHAPE: gated by the kind value
};
export const OVERRIDE_REF_LINE: Classify<OvList<"ref_lines">> = { axis: V, value: V, label: V, group_id: V, group_label: V, stick: V };
export const OVERRIDE_REGION_SHADE: Classify<OvList<"region_shades">> = { x1: V, x2: V, y1: V, y2: V, fill: V, axis: V, full_height: V };
export const OVERRIDE_INSET: Classify<OvList<"inset">> = { x: V, y: V, y2: V, at: V, lines: V };
// Nested objects inside the elements above (and inside FigureOverrides), each a
// v0.34 type whose keys 0.34's sanitizers pick by name: a new key on any of them
// is lost on a 0.34 round trip unless classified here (tsc forces it).
export const REFERENCE_STICK: Classify<ReferenceStick> = {
  intensity: V, baseline: V, height: V, color: V, visible: V, showLabel: V,
};
export const OVERRIDE_STICK: Classify<NonNullable<OvList<"ref_lines">["stick"]>> = {
  intensity: V, baseline: V, height: V, color: V, visible: V, show_label: V,
};
export const OVERRIDE_LEGEND: Classify<NonNullable<FigureOverrides["legend"]>> = { show: V, loc: V, frame: V, anchor: V, title: V };
export const OVERRIDE_TICKS: Classify<NonNullable<FigureOverrides["ticks"]>> = { dir: V, len: V, minor: V };
export const OVERRIDE_SPINES: Classify<NonNullable<FigureOverrides["spines"]>> = { top: V, right: V };
/** `margins` and `page_pad` share one shape (asserted below). */
export const OVERRIDE_BOX: Classify<NonNullable<FigureOverrides["margins"]>> = { left: V, right: V, top: V, bottom: V };
type _Margins = keyof NonNullable<FigureOverrides["margins"]>;
type _PagePad = keyof NonNullable<FigureOverrides["page_pad"]>;
export const OVERRIDE_BOX_SHARED: [_Margins] extends [_PagePad] ? ([_PagePad] extends [_Margins] ? true : never) : never = true;
export const FIGURE_OVERRIDES: Classify<FigureOverrides> = {
  font_size: V, font_name: V, title_size: V, label_size: V, tick_size: V, legend_size: V, legend: V, ticks: V,
  spines: V, x_lim: V, x_reversed: V, y_lim: V, y2_lim: V, margins: V, page_pad: V, grid: V, annotations: V,
  x_breaks: V, shapes: V, ref_lines: V, region_shades: V, inset: V,
  // Wire-only like `layers` (`overlays` from the gated `PlotView.overlays`): built from the gated `PlotView.exchangeXY` at
  // export time, never persisted by sanitizeFigureOverrides.
  layers: K, exchange_xy: K, overlays: K, point_labels: K,
};

// The export-request element is a subset of Annotation, plus the note's look keys (colour, family, bold, italic, rotate: the
// wire twins of `Annotation.look`, `lib/noteLookWire.ts`; and `frame.width`). Those the Figure Builder's annotation editor writes
// into a saved override: NESTED KEYS `color` / `family` / `bold` / `italic` / `rotate` of an override annotation and
// `frame.width`: SAFE-DROP, classified by hand against `git show v0.46.0:frontend/src/lib/figureOverridesSanitize.ts`, which builds
// each annotation key by key (text, x, y, size, anchor, dot, corner, frame fill / stroke / opacity / pad) and so drops them on
// open + save: the note reopens upright, in the plot's font and colour, with a one-pixel frame; never a wrong value, no
// neighbour lost. Not gated.
type _OverrideAnnotationIsAnnotation = Exclude<
  keyof NonNullable<FigureOverrides["annotations"]>[number],
  keyof Annotation | "color" | "family" | "bold" | "italic" | "rotate"
> extends never ? true : never;
export const OVERRIDE_ANNOTATION_OK: _OverrideAnnotationIsAnnotation = true;
