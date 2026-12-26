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
const S = "safe-drop" as const;

// The export-request object persisted in figure documents (publication deltas,
// templates). `layers` is wire-only: sanitizeFigureOverrides never persists it.
export type OvList<K extends keyof FigureOverrides> = NonNullable<FigureOverrides[K]> extends readonly (infer E)[] ? E : NonNullable<FigureOverrides[K]>;
// The wire elements inside an overrides object (snake_case, no ids). Same story.
export const OVERRIDE_SHAPE: Classify<OvList<"shapes">> = {
  kind: V, x1: V, y1: V, x2: V, y2: V, anchor: V, stroke: V, fill: V, opacity: V, width: V, dash: V,
  x3: K, y3: K, length: K, orient: K, text: K, triangle: K, arc: K, pts: K, // see SHAPE: gated by the kind value (a many-point kind is unknown to v0.46.0, which drops the shape whole)
};
export const OVERRIDE_REF_LINE: Classify<OvList<"ref_lines">> = { axis: V, value: V, label: V, group_id: V, group_label: V, stick: V, edge: S, show_value: S }; // edge / show_value: an Origin frame line (see REF_LINE): an older renderer reads neither and draws the line at `value`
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
export const OVERRIDE_LEGEND: Classify<NonNullable<FigureOverrides["legend"]>> = { show: V, loc: V, frame: V, anchor: V, point: S, pin: S, columns: S, width: S, size: S, title: V }; // point, pin, columns, width, size: SAFE-DROP, see below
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
  // `waterfall_fill` is wire-only too: built at export time from the gated `PlotView.waterfallFill` (lib/waterfallFill.ts).
  layers: K, exchange_xy: K, overlays: K, point_labels: K, waterfall_fill: K, frame: K, fit_labels: K, // `fit_labels`: wire-only, built at export time from Curve Fit's session-only annotation links; `frame`: wire-only, built at export time from `PlotView.plotFrame` (safe-drop)
  title_imported: K, // wire-only: set at export time from the page the window names (lib/importedTitle.ts)
};

// The export-request element is a subset of Annotation: a new key must be one. The note's own look rides in ONE nested key, `look`
// (the shape of `Annotation.look`; the Figure Builder's annotation editor writes it): SAFE-DROP, classified by hand against
// `git show v0.46.0:frontend/src/lib/figureOverridesSanitize.ts`, which builds each override annotation key by key and so drops it on
// open + save: the note reopens upright, in the plot's font and colour, with a one-pixel frame; never a wrong value, no neighbour
// lost. Not gated. (The plot's own notes send the same look as flat wire keys, `lib/noteLookWire.ts`, never saved.)
type _OverrideAnnotationIsAnnotation = Exclude<
  keyof NonNullable<FigureOverrides["annotations"]>[number],
  keyof Annotation
> extends never ? true : never;
export const OVERRIDE_ANNOTATION_OK: _OverrideAnnotationIsAnnotation = true;

// NESTED KEYS `overrides.legend.pin` and `.point` (a legend placed by hand: `loc: "axes"`, `point` = the pinned point, `pin` = which
// point, `anchor` = the box's top left corner): SAFE-DROP, classified by hand against `git show v0.61.0:` figureOverridesParse.ts (neither key), figure_overrides.py and
// PolarLegendSpec (`axes` is known, extra keys are ignored): that release draws a saved report figure with the box hung by its
// top left at the anchor, where it stood, and drops both on a re-save; the figure never fails to render. Not gated, so no new rung.
// `.columns`, `.width` and `.size` (the box's layout on screen, beside `pin`): the same, dropped by that release, which lays the box out itself.

// NEW VALUE: `legendXY` of four or five numbers, a legend placed by hand (`PlotView`, a plot recipe, a Graph Builder block, a graph format;
// lib/legendHand.ts): SAFE-DROP against v0.61.0, whose reader takes a pair only: it shows the legend at its corner, never at a
// wrong place, and loses the hand place if the file is saved there. Where a legend stands, never a value. Not gated.
