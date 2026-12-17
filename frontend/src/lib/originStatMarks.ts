// The page's colour legend, significance stars and X-column box of an Origin box / violin / strip page as Stat Stage picks
// (`StatPicks.dist2Extra`, F-420 to F-429). Pure; `statAxisSeed` calls it.
//
//  - The legend entries ride only on a page that groups by Comments (`stat_group_row`), with their BINDING: an entry names columns, so
//    each plotted channel is saved with the entry (its place in its run of equal comments) it belonged to at import. The stage colours a
//    box by its column's own entry and draws the legend only while every drawn column is bound (`statLiveText`).
//  - The stars ride only where the importer proved the axis range (`stat_boxes_at_k`), each with its binding: the dataset the page
//    was imported on and the channel of every curve in order. A curve whose column is not in the dataset (or two on one column)
//    refuses the whole set: a binding with a hole proves nothing.
//  - The X column as a box rides with the dataset and the plotted columns it stood between.
import { cleanLegendBind, cleanLegendLabels, cleanStars, cleanXBox, STAR_TEXT, type LegendBind, type StarSet, type XBox } from "./statPageMarks";
import { cleanBoxRule, type BoxRule } from "./boxRule";
import { BOX_DEFAULTS, levelKey, type BoxLook } from "./boxLook";
import type { OriginFigure } from "./originFigureTypes";
import type { StatMarksByMode, StatPicks } from "./plotviewSanitize";
import type { Dataset } from "./types";

type MarksFig = Pick<OriginFigure, "curves" | "legend_labels" | "annotation_marks" | "stat_group_row" | "stat_boxes_at_k" | "stat_brackets" | "legend_pos">;

interface Cols {
  meta: Record<string, unknown>;
  letters: string[];
  xName: string;
  /** Every curve's channel in order (-1: the sheet's X column), or null when a curve is off this dataset or a column repeats. */
  chs: number[] | null;
}

function columnsOf(fig: MarksFig, ds: Dataset): Cols {
  const meta = (ds.data.metadata ?? {}) as Record<string, unknown>;
  const letters = Array.isArray(meta.origin_column_names) ? (meta.origin_column_names as unknown[]).map(String) : [];
  const xName = String(meta.x_column_name ?? "");
  const curves = fig.curves ?? [];
  const known = curves.every((c) => (xName !== "" && c.y === xName) || letters.includes(c.y)); // a hole proves nothing
  const chs = curves.map((c) => (xName !== "" && c.y === xName ? -1 : letters.indexOf(c.y)));
  return { meta, letters, xName, chs: known && new Set(chs).size === chs.length ? chs : null };
}

function starSet(fig: MarksFig, ds: Dataset, chs: number[] | null): StarSet | undefined {
  if (!fig.stat_boxes_at_k || !chs) return undefined;
  const notes = (fig.annotation_marks ?? []).flatMap((m) =>
    m.anchor && STAR_TEXT.test(m.text) ? [{ x: m.x, y: m.y, text: m.text, anchor: m.anchor }] : []);
  return cleanStars({ ds: ds.id, cols: (fig.curves ?? []).map((c) => c.y), notes, brackets: fig.stat_brackets });
}

/** Each curve's entry: its place in its run of equal comments, when every run has exactly as many columns as the page has entries. */
function legendBind(fig: MarksFig, ds: Dataset, c: Cols, labels: string[] | undefined): LegendBind | undefined {
  const comments = (c.meta.column_comments ?? {}) as Record<string, unknown>;
  const texts = (fig.curves ?? []).map((cv) => String(comments[cv.y] ?? ""));
  if (!labels || !c.chs || texts.length === 0 || texts.some((t) => t === "")) return undefined;
  let start = 0;
  const levels = texts.map((t, i) => {
    if (i > 0 && t !== texts[i - 1]) start = i;
    return i - start;
  });
  const whole = levels.length % labels.length === 0 && levels.every((l, i) => l === i % labels.length);
  // Origin's place for the legend rides only where the importer proved the box axis the position is measured on
  const at = fig.stat_boxes_at_k && fig.legend_pos ? { at: fig.legend_pos } : {};
  return whole ? cleanLegendBind({ ds: ds.id, cols: (fig.curves ?? []).map((cv) => cv.y), levels, ...at }, labels) : undefined;
}

/** The sheet's X column drawn as one of the page's boxes (Origin plots column A of a sheet as the first box; the Y list cannot hold it):
 *  its place and the plotted columns around it, only when every other curve is a column of this dataset and X is the default. */
function xBox(fig: MarksFig, ds: Dataset, c: Cols): XBox | undefined {
  const curves = fig.curves ?? [];
  const at = c.xName === "" ? -1 : curves.findIndex((cv) => cv.y === c.xName);
  const own = curves.every((cv) => cv.x === "" || cv.x === c.xName);
  const others = curves.filter((_, i) => i !== at).map((cv) => c.letters.indexOf(cv.y));
  if (at < 0 || !own || others.some((o) => o < 0) || new Set(curves.map((cv) => cv.y)).size !== curves.length) return undefined;
  return cleanXBox({ ds: ds.id, x: c.xName, at, left: curves[at - 1]?.y ?? null, right: curves[at + 1]?.y ?? null });
}

export function statMarksSeed(fig: MarksFig, ds: Dataset): { legendLabels?: string[]; legendBind?: LegendBind; stars?: StarSet; xBox?: XBox } {
  const c = columnsOf(fig, ds);
  const legendLabels = fig.stat_group_row ? cleanLegendLabels(fig.legend_labels) : undefined;
  const bind = legendBind(fig, ds, c, legendLabels);
  const stars = starSet(fig, ds, c.chs);
  const x = xBox(fig, ds, c);
  return { ...(legendLabels && bind ? { legendLabels, legendBind: bind } : {}), ...(stars ? { stars } : {}), ...(x ? { xBox: x } : {}) };
}

const PCT_PAIR: Record<number, [number, number]> = { 1: [10, 90], 2: [5, 95], 3: [1, 99] };

/** Origin's whisker and quantile settings as the stage's box rule (F-620): `WhiskerRange` 6 coefficient x IQR, 7 min to max, 0 none,
 *  1 / 2 / 3 the 10 / 90, 5 / 95, 1 / 99 percentiles, 4 / 5 mean +/- coefficient x SD / SE (the coefficient is read as the multiplier:
 *  Origin reports no whisker ends, so that reading is judged by the picture, not by a number); `quantile` "default" is Origin's own rule
 *  (EDF with averaging), an unread quantile stays the app's linear one. `undefined` when the rule is the app's default. */
export function boxRuleSeed(box: OriginFigure["stat_box"]): BoxRule | undefined {
  if (!box) return undefined;
  const k = box.whisker_coeff;
  const whisker: BoxRule =
    box.whisker === 6 ? { whisker: "iqr", k }
    : box.whisker === 7 ? { whisker: "range" }
    : box.whisker === 0 ? { whisker: "none" }
    : box.whisker === 4 ? { whisker: "sd", k }
    : box.whisker === 5 ? { whisker: "se", k }
    : box.whisker in PCT_PAIR ? { whisker: "pct", lo: PCT_PAIR[box.whisker][0], hi: PCT_PAIR[box.whisker][1] }
    : {};
  return cleanBoxRule({ ...whisker, ...(box.quantile === "default" ? { quantile: "avg" } : {}) });
}

/** The widths the file stated, in Origin's points, as the look's own widths and the record of what the import found (`BoxLook.originPt`), so the
 *  export draws them times the page scale until the user changes one (F-887). Nothing for a width the file leaves automatic. */
function originLineWidths(look: NonNullable<OriginFigure["box_look"]>): Pick<BoxLook, "edgeWidth" | "medianWidth" | "whiskerWidth" | "capWidth" | "originPt"> {
  const w = look.widths ?? {};
  const markSize = look.mean?.size ?? look.percentiles?.[0]?.size;
  const own = {
    ...(w.edge != null ? { edgeWidth: w.edge } : {}),
    ...(w.median != null ? { medianWidth: w.median } : {}),
    ...(w.whisker != null ? { whiskerWidth: w.whisker } : {}),
    ...(w.caps != null ? { capWidth: w.caps } : {}),
  };
  const outlierSize = look.outlier_mark?.size;
  const extremeSize = look.extreme_mark?.size;
  const pt = { ...own, ...(markSize != null ? { markSize } : {}), ...(outlierSize != null ? { outlierSize } : {}), ...(extremeSize != null ? { extremeSize } : {}) };
  return Object.keys(pt).length ? { ...own, originPt: pt } : {};
}

type PageLook = NonNullable<OriginFigure["box_look"]>;

/** Origin's automatic cap is `cap_pitch` of the category pitch long (F-1485); the look holds it as a percent of the box, which the app draws
 *  `BOX_DEFAULTS.width` percent of a slot wide (`frac`, Origin's own box share of the pitch, where the file proved it), so the cap is as long
 *  on the page as Origin's. Nothing when the file did not prove it. */
function capLength(pitch: number | undefined, frac?: number): { capLength?: number } {
  if (pitch == null || !(pitch > 0)) return {};
  const pct = (100 * pitch) / ((frac != null ? 100 * frac : BOX_DEFAULTS.width) / 100);
  return pct <= 100 ? { capLength: Math.round(pct * 100) / 100 } : {};
}

/** The colour-bearing keys of one importer look (the page's, or what ONE box adds to it) as a `BoxLook`. `hasMark`: the page look already holds
 *  the author's outlier symbol, so a box that only restates the border-coloured dot adds none. `outliersOn`: Origin draws outliers (`stat_box.outliers`);
 *  where it does not, the outlier and extreme marks keep the author's style but carry no `on: true`, so the stage's Points setting (seeded "none")
 *  alone decides whether a dot is drawn, on screen and in the export (F-1170). */
function colourLook(look: Partial<PageLook>, hasMark: boolean, outliersOn = true, dots?: PageLook["points"]): BoxLook {
  const sized = (s: number | undefined): { size?: number } => (s != null ? { size: s } : {});
  const own = look.outlier_mark; // the author's own outlier symbol (F-925); else the border-coloured dot of the app
  const lit = outliersOn ? { on: true as const } : {};
  const mark = own ? { ...lit, ...own } : look.outliers && !hasMark ? { ...lit, edge: look.outliers, fill: look.outliers } : undefined;
  const m = look.mean;
  return {
    ...(look.style ? { style: look.style === "dots" ? ("dots" as const) : ("none" as const) } : {}),
    ...(dots && look.edge ? { points: { where: dots.where, jitter: dots.jitter, size: dots.size, shape: dots.shape, fill: look.edge, edge: look.edge, opacity: 1 } } : {}),
    ...(look.fill ? { fillColor: look.fill } : {}),
    ...(look.alpha != null ? { fillAlpha: look.alpha } : {}),
    ...(look.edge ? { edgeColor: look.edge } : {}),
    ...(look.whisker ? { whiskerColor: look.whisker } : {}),
    ...(look.median ? { medianColor: look.median } : {}),
    ...(mark ? { outliers: mark } : {}),
    ...(look.extreme_mark ? { extreme: { ...lit, ...look.extreme_mark } } : {}),
    ...(m ? { mean: { on: true, shape: m.shape, edge: m.edge, fill: m.fill, ...sized(m.size) } } : {}),
    ...(look.percentiles?.length ? { percentiles: look.percentiles.map((q) => ({ p: q.p, on: true, shape: q.shape, edge: q.edge, fill: q.fill, ...sized(q.size) })) } : {}),
  };
}

/** What each box adds to the page look, under the box's own name (F-955): the names of the plotted columns, one per curve in the look's order.
 *  Only where every name is there and no two are alike (a look keyed by a label that two boxes share would colour both), else `undefined`. */
function boxLooksByName(boxes: Partial<PageLook>[], names: readonly (string | null)[] | undefined, hasMark: boolean, outliersOn: boolean, dots?: PageLook["points"]): Record<string, BoxLook> | undefined {
  if (!names || names.length !== boxes.length || names.some((n) => !n) || new Set(names).size !== names.length) return undefined;
  const out: Record<string, BoxLook> = {};
  boxes.forEach((b, i) => {
    const own = colourLook(b, hasMark, outliersOn, dots);
    if (Object.keys(own).length) out[levelKey(names[i] as string)] = own;
  });
  return out;
}

/** The layer's connect line (`box_look.connect`) as the look's: `group` is Origin's automatic colour. */
function connectOf(c: NonNullable<PageLook["connect"]>): NonNullable<BoxLook["connect"]> {
  return { what: c.what, color: c.color === "group" ? "group" : c.color, width: c.width };
}

/** The importer's box look (`OriginFigure.box_look`, F-861 to F-866) as the look of "all groups" (`statMarks.box.seriesLooks["*"]`): the
 *  author's one fill, border, whisker, median, outlier and mean colours instead of the palette's per-box ones. The mean is a look mark, so
 *  the stage's own mean summary is left off (the two would draw a mean twice); a mean the importer could not read stays the stage's own.
 *  A page whose boxes differ in colour (`look.boxes`, F-955) adds each box's own colours under its column's name (`names`); without a
 *  name for every box the page keeps the palette. `base` (the page's marks without a look) when the page proves none. */
export function boxLookSeed(look: OriginFigure["box_look"], base: StatMarksByMode | undefined, names?: readonly (string | null)[]): StatMarksByMode | undefined {
  if (!look) return base;
  const hasMark = !!look.outlier_mark;
  const outliersOn = base?.box?.points !== "none"; // Origin's Outliers setting, seeded by `boxMarksSeed` (F-1170)
  const each = look.boxes ? boxLooksByName(look.boxes, names, hasMark, outliersOn, look.points) : {};
  if (!each) return base; // boxes that differ but cannot be told apart: no look at all, never the first box's colours on all of them
  const frac = look.box_frac != null && look.box_frac >= 0.05 && look.box_frac <= 1 ? look.box_frac : undefined; // Origin's drawn box, share of the pitch (F-1500)
  const lines = { ...originLineWidths(look), ...capLength(look.cap_pitch, frac), ...(frac != null ? { width: Math.round(frac * 10000) / 100 } : {}) };
  return {
    box: {
      ...(base?.box ?? {}),
      summary: look.mean ? "none" : (base?.box?.summary ?? "none"),
      errorBars: "none",
      ...(look.points ? { points: "all" as const } : {}), // a dots-only layer shows its raw points
      seriesLooks: { "*": { ...colourLook(look, false, outliersOn, look.points), ...lines, ...(look.connect ? { connect: connectOf(look.connect) } : {}) }, ...each },
    },
  };
}

/** A box page's own marks as the Stat Stage's options (F-604, F-620): Origin's outliers shown or hidden (`points` "outliers" / "none"), its
 *  mean marker (`summary` "mean" with no bars: Origin's mean symbol carries none), and its whisker and quantile rule (`boxRule`, see
 *  `boxRuleSeed`). Dots beside the box are not seeded: the page then lists it (`box_whisker_rule_differs`). */
export function boxMarksSeed(box: OriginFigure["stat_box"]): StatMarksByMode | undefined {
  if (!box) return undefined;
  const boxRule = boxRuleSeed(box);
  const marks = {
    points: !box.outliers ? ("none" as const) : ("outliers" as const),
    ...(box.mean ? { summary: "mean" as const, errorBars: "none" as const } : {}),
    ...(boxRule ? { boxRule } : {}),
  };
  return { box: marks };
}

/** A violin layer's inner box and mean as the stage's violin options (F-604): a box drawn (`box_style` 1) is the inner median and quartile
 *  lines, none is `none`; the mean marker is `violinMean`. The stage draws no inner whiskers, so none are seeded. */
export function violinInnerSeed(box: OriginFigure["stat_box"]): Pick<StatPicks, "violinMarks" | "violinMean"> {
  if (!box) return {};
  return { violinMarks: box.box_style === 0 ? "none" : "both", violinMean: box.mean };
}

/** The same inner box and mean as the PLAIN violin's look (`statMarks.violin.seriesLooks["*"]`, `lib/statModeLook`): the plain violin reads its own
 *  look, never the half violin's picks, so a window saved before this look existed keeps its inner box. */
export function violinLookSeed(box: OriginFigure["stat_box"]): StatMarksByMode | undefined {
  if (!box) return undefined;
  return { violin: { seriesLooks: { "*": { inner: box.box_style === 0 ? "none" : "both", ...(box.mean ? { mean: { on: true } } : {}) } } } };
}
