// Origin layers that stand on ONE frame with ONE X range and ONE Y range are one plot in Origin's picture: a layer has no
// face of its own, so the curves of all of them show, the later layer's on top (F-1661: Perceived Graph29, two shaded curves;
// cleaned_data Graph2, 43 curves under one). In the app each layer became an opaque panel and the last one hid the rest. Here
// such layers are read as one layer, before the apply chooses how to draw the page: the curves in layer order, each layer's
// notes, lines and bands (all in the same units), and one legend that lists what each layer's own legend lists.
//
// Fails closed: a layer with anything this file does not know how to join (a map, a plot range, a statistics plot, bars in two
// layers ...) stays a layer of its own. An upper layer with a right axis of its own is a second Y axis (`ownsYAxis`), not this.
// Lazy with the Origin apply (`store/originApplyRun.ts`, `store/originPageRebuild.ts`).

import { figureLayerFamily, type OriginFigureEntry } from "./originFigures";
import { framesCoincide } from "./originPanels";
import { sameAxisRange } from "./originSameRange";
import type { OriginCurve, OriginFigure } from "./types";

type Loose = OriginFigure & { axes_exchanged?: boolean; stack_percent?: boolean; tick_labels_hidden?: string[] };

/** What a layer may carry and still join another: axis state (equal, or taken from the layer that draws the axis), lists that
 *  are appended, and facts about the page. */
export const JOINS = new Set([
  "name", "layer", "layers_not_read", "map_plot_not_decoded", "frame", "page", "n_curves", "source_hint", "fidelity", "saved_preview", "axes_exchanged", "element_scale",
  "x_from", "x_to", "x_log", "y_from", "y_to", "y_log", "x_step", "y_step", "x_scale_type", "y_scale_type", "axis_scale_not_drawn",
  "scale_marks_not_drawn", "x_title", "y_title", "y2_title", "x_title_hidden", "y_title_hidden", "y2_title_hidden", "x_title_auto",
  "y_title_auto", "y2_title_auto", "text_pt", "axis_sides", "tick_sides", "tick_marks", "tick_decimals", "tick_label_divide", "minor_ticks",
  "tick_number_format", "typed_ticks", "typed_ticks_not_drawn", "number_format_not_drawn",
  "tick_labels_hidden", "curves", "curve_sheet_notes", "curve_sheet_omitted", "annotations", "annotation_marks", "page_notes",
  "region_shades", "ref_lines", "ref_lines_not_drawn", "drawn_shapes", "drawn_shapes_refused", "show_legend", "legend_labels",
  "legend_unlisted", "legend_order", "legend_above", "legend_columns", "legend_boxes", "legend_title", "legend_pos", "plot_title", "data_marks",
]);
const empty = (v: unknown): boolean => v == null || v === false || v === "" || (Array.isArray(v) && !v.length);
const PLOTS = new Set<string | undefined>([undefined, "area", "step", "step_pre", "step_mid", "column", "bar"]);
const isBar = (c: OriginCurve): boolean => c.plotType === "column" || c.plotType === "bar";

const joinable = (f: OriginFigure): boolean =>
  !!f.frame && !!f.curves?.length && f.curves.every((c) => PLOTS.has(c.plotType)) && Object.entries(f).every(([k, v]) => JOINS.has(k) || empty(v));

/** Does layer `f`, over `host`, draw a Y axis of its own: a title on the right, its axes on the right side and not the left, or a
 *  Y title that is not the host's? */
export function ownsYAxis(host: OriginFigure, f: OriginFigure): boolean {
  return (!!f.y2_title && !f.y2_title_hidden) || (!!f.axis_sides?.includes("right") && !f.axis_sides.includes("left")) ||
    (!!host.y_title && !!f.y_title && host.y_title !== f.y_title);
}

function sameAxes(a: Loose, b: Loose): boolean {
  return framesCoincide(a.frame!, b.frame!) && !a.axes_exchanged === !b.axes_exchanged &&
    (a.x_scale_type ?? "") === (b.x_scale_type ?? "") && (a.y_scale_type ?? "") === (b.y_scale_type ?? "") &&
    sameAxisRange(a.x_from, a.x_to, a.x_log, b.x_from, b.x_to, b.x_log) &&
    sameAxisRange(a.y_from, a.y_to, a.y_log, b.y_from, b.y_to, b.y_log);
}

const listed = (f: OriginFigure): boolean => f.show_legend !== false;
/** A caption's `%(2)` means the layer's own second plot: moved on by the plots before the layer. */
const renumber = (text: string, by: number): string => text.replace(/%\((\d+)/g, (_, n: string) => `%(${Number(n) + by}`);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

function legendOf(parts: Loose[]): Partial<OriginFigure> {
  const shown = parts.find(listed);
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((n, p) => n + p.curves!.length, 0));
  const moved = (read: (p: Loose) => number[]): number[] => parts.flatMap((p, i) => read(p).map((c) => c + starts[i]));
  const plots = (p: Loose): number[] => range(p.curves!.length);
  const unlisted = moved((p) => (listed(p) ? (p.legend_unlisted ?? []) : plots(p)));
  const boxes = parts.flatMap((p, i) => (p.legend_boxes ?? []).map((b) => ({ ...b, plots: b.plots.map((c) => c + starts[i]) })));
  return {
    show_legend: !!shown,
    legend_labels: parts.some((p) => p.legend_labels?.length)
      ? parts.flatMap((p, i) => plots(p).map((c) => renumber(p.legend_labels?.[c] ?? "", starts[i])))
      : [],
    legend_unlisted: unlisted.length ? unlisted : undefined,
    legend_order: parts.some((p) => p.legend_order) ? moved((p) => p.legend_order ?? plots(p)) : undefined,
    legend_boxes: boxes.length ? boxes : undefined,
    legend_title: shown?.legend_title,
    legend_pos: shown?.legend_pos,
    legend_above: shown?.legend_above,
    legend_columns: shown?.legend_columns,
  };
}

/** The axis state: from the first layer that draws tick labels; a title that layer does not show, from the first that does. */
function axesOf(parts: Loose[]): Loose {
  const draws = (p: Loose): boolean => (p.tick_labels_hidden?.length ?? 0) < 2 && p.axis_sides?.length !== 0;
  const base: Loose = { ...(parts.find(draws) ?? parts[0]) };
  for (const a of ["x", "y"] as const) {
    if (base[`${a}_title`]) continue;
    const from = parts.find((p) => p[`${a}_title`]);
    if (!from) {
      base[`${a}_title_hidden`] = parts.every((p) => p[`${a}_title_hidden`]) || undefined; // blank only where every layer hides it
      continue;
    }
    base[`${a}_title`] = from[`${a}_title`];
    base[`${a}_title_hidden`] = from[`${a}_title_hidden`];
    base[`${a}_title_auto`] = from[`${a}_title_auto`];
    if (from.text_pt?.[`${a}_title`]) base.text_pt = { ...base.text_pt, [`${a}_title`]: from.text_pt[`${a}_title`] };
  }
  // the title over the frame (F-1614), whichever layer holds its text box
  const titled = parts.find((p) => p.plot_title);
  if (titled) {
    base.plot_title = titled.plot_title;
    if (titled.text_pt?.plot_title) base.text_pt = { ...base.text_pt, plot_title: titled.text_pt.plot_title };
  }
  // an automatic X title names the X of the layer that shows it, not of every layer on the frame
  const auto = base.x_title ? -1 : parts.findIndex((p) => !p.x_title_hidden);
  if (auto > 0 && parts[auto].curves?.length) base.x_title_curve = parts.slice(0, auto).reduce((n, p) => n + (p.curves?.length ?? 0), 0);
  // labels typed on single ticks, whichever layer holds the table
  base.typed_ticks ??= parts.find((p) => p.typed_ticks)?.typed_ticks;
  const hidden = ["x", "y"].filter((a) => parts.every((p) => p.tick_labels_hidden?.includes(a)));
  base.tick_labels_hidden = hidden.length ? hidden : undefined;
  if (parts.every((p) => p.axis_sides)) base.axis_sides = [...new Set(parts.flatMap((p) => p.axis_sides!))];
  return base;
}

function joined(parts: Loose[]): OriginFigure {
  const all = <T>(read: (p: Loose) => T[] | undefined): T[] => parts.flatMap((p) => read(p) ?? []);
  const some = <T>(read: (p: Loose) => T[] | undefined): T[] | undefined => (all(read).length ? all(read) : undefined);
  const refused: Record<string, number> = {};
  for (const p of parts) for (const [k, n] of Object.entries(p.drawn_shapes_refused ?? {})) refused[k] = (refused[k] ?? 0) + n;
  const [host] = parts;
  return {
    ...axesOf(parts),
    ...legendOf(parts),
    layer: host.layer,
    layers_joined: parts.map((p) => p.layer ?? 1),
    frame: host.frame,
    n_curves: parts.reduce((n, p) => n + p.n_curves, 0),
    curves: all((p) => p.curves),
    annotations: all((p) => p.annotations),
    annotation_marks: some((p) => p.annotation_marks),
    page_notes: some((p) => p.page_notes),
    region_shades: some((p) => p.region_shades),
    ref_lines: some((p) => p.ref_lines),
    ref_lines_not_drawn: some((p) => p.ref_lines_not_drawn),
    data_marks: some((p) => p.data_marks),
    drawn_shapes: some((p) => p.drawn_shapes),
    drawn_shapes_refused: Object.keys(refused).length ? refused : undefined,
    curve_sheet_notes: some((p) => p.curve_sheet_notes),
    curve_sheet_omitted: some((p) => p.curve_sheet_omitted),
  };
}

/** `family` (one page's layers, in layer order) with every set of layers that share their axes read as one layer: the lowest,
 *  which keeps its id. The same array when there is none. */
export function joinSharedAxes<T extends OriginFigureEntry>(family: T[]): T[] {
  const groups: T[][] = [];
  for (const e of family) {
    const to = joinable(e.figure) && e.datasetId
      ? groups.find(([h, ...rest]) => joinable(h.figure) && !!h.datasetId && sameAxes(h.figure, e.figure) && !ownsYAxis(h.figure, e.figure) &&
          !([h, ...rest].some((m) => m.figure.curves!.some(isBar)) && e.figure.curves!.some(isBar)))
      : undefined;
    if (to) to.push(e);
    else groups.push([e]);
  }
  if (groups.length === family.length) return family;
  // the members are prepared: their books are already the mapped ones
  return groups.map((g) => (g.length === 1 ? g[0] : { ...g[0], sourceOverrides: undefined, figure: joined(g.map((e) => e.figure)) }));
}

/** The page as the apply reads it: `entry`, and the project's figures with the entry's page joined. `prepare` resolves a layer's
 *  own books and title codes first (they mean that layer's plots). */
export function sharedAxesPage(
  entry: OriginFigureEntry & { datasetId: string },
  all: OriginFigureEntry[],
  prepare: (e: OriginFigureEntry) => OriginFigureEntry,
): { entry: OriginFigureEntry & { datasetId: string }; all: OriginFigureEntry[] } {
  const page = figureLayerFamily(entry, all);
  if (page.length < 2) return { entry, all };
  const family = page.map(prepare);
  const kept = joinSharedAxes(family);
  if (kept === family) return { entry, all };
  const byId = new Map(kept.map((e) => [e.id, e]));
  const inPage = new Set(page.map((e) => e.id));
  // the joined layer that now holds `entry`'s curves: its own, else the one on the same axes
  const own = byId.get(entry.id) ?? kept.find((e) => e.figure.frame && sameAxes(e.figure, entry.figure)) ?? entry;
  return { entry: { ...own, datasetId: own.datasetId ?? entry.datasetId }, all: all.flatMap((e) => (inPage.has(e.id) ? (byId.has(e.id) ? [byId.get(e.id)!] : []) : [e])) };
}
