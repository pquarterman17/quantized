// Origin curve style and legend-text helpers (bundle headroom slice 18,
// `plans/BUNDLE_HEADROOM.md`), moved verbatim out of `./originFigures`. Only
// the lazy Origin-apply modules call them (`./originFigureSelection` and
// `./originOverlayFigure`), so they ship with that load. Do not import this
// from an eagerly-reachable module, and do not re-export it from
// `./originFigures`: either folds it back into the eager bundle.

import { originBarLabelFields } from "./originBarLabels";
import { originBarLookFields } from "./originBarLook";
import { originSymbolSize } from "./originSymbolRatio";
import { plotStyle } from "./plotStylePrefs";
import { KIND_FALLBACK, validKind } from "./symbolGeometry";
import type { OriginFigure } from "./originFigureTypes";
import type { Dataset, MarkerShape, OriginCurve, SeriesStyle } from "./types";

const MARKER_SHAPES: ReadonlySet<string> = new Set([
  "circle", "square", "triangle", "downtriangle", "diamond", "plus", "cross", "star",
]);

/** The dash, symbol interior and symbol colours of a decoded curve (F-430 on), as `SeriesStyle` keys.
 *  A dash goes on a line only; the symbol keys only on a curve that draws symbols (`out.marker`),
 *  so a line the record says has no symbols never gets an open or filled marker. */
function originLookFields(
  curve: Pick<OriginCurve, "style" | "lineStyle" | "connect" | "markerFill" | "markerInterior" | "markerAlpha" | "markerEdge" | "markerFillColor" | "markerEdgeWidth">,
  out: SeriesStyle,
): SeriesStyle {
  const look: SeriesStyle = {};
  if (curve.lineStyle && curve.style !== "scatter") {
    // Origin's dash and dot are longer than the app's own "dashed" / "dotted" (8 4, 2 4 pt) and grow with the width
    // (specimens_w52 section 5): an imported one keeps its name and carries the marker `dash: "origin"` (F-710), so it
    // draws Origin's lengths at the line's width, on screen and in the export, and still reads as "Dashed" in the popup.
    look.line = curve.lineStyle;
    if (curve.lineStyle === "dashed" || curve.lineStyle === "dotted") look.dash = "origin";
  }
  if (curve.connect === "spline" && curve.style !== "scatter") look.connect = "spline"; // Origin's cubic Spline connect (F-451)
  if (!out.marker) return look;
  if (curve.markerFill) look.markerFill = curve.markerFill;
  if (curve.markerInterior) look.markerInterior = curve.markerInterior; // F-715
  if (typeof curve.markerAlpha === "number") look.markerAlpha = curve.markerAlpha;
  const hex = (c?: string) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : undefined);
  if (hex(curve.markerEdge)) look.markerEdge = curve.markerEdge;
  if (hex(curve.markerFillColor)) look.markerFillColor = curve.markerFillColor;
  // Origin's own edge thickness (F-1800), points of its page like the symbol's size. A solid symbol states none, or 0 when it is
  // see-through: an opaque edge would outline the faint body (F-1612).
  const w = curve.markerEdgeWidth;
  if (typeof w === "number" && w <= 20 && (w > 0 || (w === 0 && look.markerAlpha !== undefined))) look.markerEdgeWidth = w;
  return look;
}

/** Translate a decoded Origin curve's style fields into a plot SeriesStyle.
 *  "scatter" → markers, no connecting line (width 0); "line" → a solid line at
 *  the default width (set explicitly so the figure looks like Origin even if
 *  the user's default trace is Scatter); a decoded `color` (#RRGGBB) and
 *  `symbol` (marker shape) apply on top — including when line/scatter itself
 *  wasn't recovered (e.g. Origin's line+symbol plots still get their color and
 *  marker glyph). Returns null when nothing was decoded, so callers leave that
 *  series to the default trace/palette rather than forcing a look. */
export function originCurveSeriesStyle(
  curve: Pick<OriginCurve, "yOffset" | "style" | "dropLines" | "dropWidth" | "dropColor" | "color" | "symbol" | "lineWidth" | "symbolSize" | "lineStyle" | "connect" | "markerFill" | "markerInterior" | "markerAlpha" | "markerEdge" | "markerFillColor" | "markerEdgeWidth" | "plotType" | "errBand" | "histBins" | "barFill" | "barEdge" | "barEdgeWidth" | "barPattern" | "barPatternColor" | "barPatternWidth" | "barByPoint" | "barAlpha" | "barCluster" | "dataLabels" | "rows" | "barSide" | "barStack"> | undefined,
  figure?: { y_log: boolean } & Partial<Pick<OriginFigure, "curves" | "text_pt">>,
): SeriesStyle | null {
  if (!curve) return null;
  const out: SeriesStyle = {};
  if (curve.rows) out.rows = { from: curve.rows.from, to: curve.rows.to }; // the rows Origin plots of this curve (lib/curveRows)
  if (curve.style === "drops") {
    out.width = 0; // the sticks alone (F-1040): no line, no marker
  } else if (curve.style === "scatter") {
    out.marker = true;
    out.width = 0;
  } else if (curve.style === "line" || curve.style === "line_symbol") {
    out.width = 1.5;
    if (curve.style === "line_symbol") out.marker = true;
  }
  if (curve.color && /^#[0-9a-fA-F]{6}$/.test(curve.color)) out.color = curve.color;
  // A LINE plot (Origin plot 200) draws no symbols whatever shape its record carries: the shape and size are latent
  // there (F-1420), so only a plot that has symbols, or whose family was not recovered, turns the marker on.
  const plainLine = curve.style === "line";
  if (!plainLine && curve.symbol && MARKER_SHAPES.has(curve.symbol)) {
    out.marker = true;
    out.markerShape = curve.symbol as MarkerShape;
  } else if (!plainLine && validKind(curve.symbol)) {
    // One of Origin's other shapes (kinds 9, 10, 15 to 19, F-713): the kind, with the older glyph for a release without it.
    out.marker = true;
    out.markerKind = curve.symbol;
    out.markerShape = KIND_FALLBACK[curve.symbol];
  }
  // Decoded 2026-07-06 (u16@21/25 of the shared curve record, 1/500 pt,
  // 92/92 oracle-exact). A "scatter" curve keeps width 0: Origin stores the
  // latent line width even on symbol-only plots, and applying it would draw
  // a connecting line Origin doesn't show.
  if (typeof curve.lineWidth === "number" && curve.lineWidth > 0 && curve.style !== "scatter" && curve.style !== "drops") {
    out.width = curve.lineWidth;
  }
  if (typeof curve.symbolSize === "number" && curve.symbolSize > 0 && out.marker) {
    out.markerSize = originSymbolSize(curve.symbol, curve.symbolSize); // Origin's size in the app's glyph (F-740)
  } else if (out.marker) {
    // A symbol with no decoded size keeps the PREFERRED size: stated, so the dense-plot default (lib/markerDensity.ts) never shrinks an imported page.
    out.markerSize = plotStyle.markerSize;
  }
  Object.assign(out, originLookFields(curve, out));
  // Origin's drop lines (F-1040, F-1120): each point's solid stick down to the X axis and / or left to the Y axis, in the plot's colour, `dropWidth` points thick.
  if (curve.dropLines) {
    out.dropLines = curve.dropLines === "vertical" ? "x" : curve.dropLines === "horizontal" ? "y" : "both"; // to the bottom / left edge, as Origin (F-1120)
    out.dropDash = "solid";
    if (typeof curve.dropWidth === "number") out.dropWidth = curve.dropWidth;
    if (typeof curve.dropColor === "string" && /^#[0-9a-fA-F]{6}$/.test(curve.dropColor)) out.dropColor = curve.dropColor.toLowerCase();
  }
  // The sizes the RECORD states (not the 1.5 a line gets undecoded): Origin's, in points of its page (F-472).
  const origin: NonNullable<SeriesStyle["originPt"]> = {};
  if (typeof curve.lineWidth === "number" && curve.lineWidth > 0 && curve.style !== "scatter" && curve.style !== "drops") origin.width = curve.lineWidth;
  if (typeof curve.symbolSize === "number" && curve.symbolSize > 0 && out.marker) {
    origin.markerSize = originSymbolSize(curve.symbol, curve.symbolSize);
    origin.symbolSize = curve.symbolSize; // the number Origin's dialog shows: the curve popup shows and edits this one
    if (out.markerEdgeWidth != null) origin.markerEdgeWidth = out.markerEdgeWidth; // scales with the page like the size (F-1800)
  }
  const sized = Object.keys(origin).length ? { originPt: origin } : {};
  if (curve.plotType === "histogram" && curve.histBins) {
    // Proven bins (F-255): edge-to-edge bars binned from the column; `bars` so every reader of the style treats it as a bar series.
    return { ...(out.color ? { color: out.color } : {}), bars: true, hist: curve.histBins };
  }
  if (curve.plotType === "column" || curve.plotType === "bar") {
    // An Origin column / bar plot: bars from zero at each X — a bar plot's
    // run horizontally, with X up the side. The record's latent symbol and
    // line settings are not drawn by Origin for bars.
    const bars = curve.plotType === "bar" ? "horizontal" : true;
    return { ...originBarLookFields(curve), ...originBarLabelFields(curve, figure), bars, ...(curve.barSide ? { barSide: true } : {}), ...(curve.barStack ? { stack: true, stackSigned: true } : {}), ...(out.rows ? { rows: out.rows } : {}) }; // the fill / border / pattern the record states (wave 50, originBarLook)
  }
  if (curve.plotType === "area" || curve.plotType === "step" || curve.plotType === "step_pre" || curve.plotType === "step_mid") {
    // Origin area (plot 204): the line plus a fill down to Y = 0 (`fill:
    // "under"`). Origin step (line.connect 7, "step horizontal"): hold each Y
    // to the next X, then jump (`step: "post"`). Both are plain lines (plot
    // 204 / 200): the record's latent symbol is not drawn by Origin.
    // step_pre = Origin's "step vertical" (line.connect 8): the rise at each point's own X.
    // step_mid = "step horizontal centre" (line.connect 9): the riser at the x-midpoint (steps-mid); on a line+symbol plot (style kept) its symbols too.
    const kind = curve.plotType === "area" ? { fill: "under" as const } : { step: curve.plotType === "step_pre" ? ("pre" as const) : curve.plotType === "step_mid" ? ("mid" as const) : ("post" as const) };
    const symbols = curve.plotType === "step_mid" && curve.style === "line_symbol"; // the step kinds keep no symbol, but this one
    const stepSized = { ...(origin.width ? { width: origin.width } : {}), ...(symbols && origin.markerSize ? { markerSize: origin.markerSize, symbolSize: origin.symbolSize } : {}) };
    return { ...(symbols ? out : {}), ...(out.color ? { color: out.color } : {}), ...(out.line ? { line: out.line } : {}), ...(out.dash ? { dash: out.dash } : {}), width: out.width ?? 1.5, ...kind, ...(Object.keys(stepSized).length ? { originPt: stepSized } : {}) };
  }
  if (curve.plotType === "stacked_area" || curve.plotType === "stacked_bar") {
    // Several stacked plots of one layer (io/origin_project/opju_stack_series.py): each series sits
    // on the running total of the ones before it, as the gallery's Stacked Area / Horizontal
    // Stacked Bar build them (`stack`), the area filled to the total, the bar on its side.
    const kind = curve.plotType === "stacked_area" ? { width: out.width ?? 1.5, fill: "under" as const } : { bars: "horizontal" as const };
    // Origin stacks a bar's positives up and its negatives down on two running totals (F-1100): `stackSigned`.
    return { ...(out.color ? { color: out.color } : {}), ...kind, stack: true, ...(curve.plotType === "stacked_bar" ? { stackSigned: true } : {}) };
  }
  // Origin fills this curve's Y error as a band (record offset 28, opju_error_bars.py)
  if (curve.errBand) out.errorBar = { band: true };
  // F-450: where Origin draws the curve, in data units; only on a linear Y axis (the unit on a log axis is not proven, so the figure keeps its note).
  if (figure && !figure.y_log && typeof curve.yOffset === "number" && Number.isFinite(curve.yOffset) && curve.yOffset) out.yOffset = curve.yOffset;
  return Object.keys(out).length > 0 ? { ...out, ...sized } : null;
}
// A leading swatch marker Origin's own legend text carries per curve
// (`\l(n)`) — our legend already draws its own colour/marker swatch, so this
// code (plus any whitespace right after it) is always dropped, never shown.
const LEGEND_SWATCH_RE = /\\l\(\d+\)\s*/g;
// The plain auto-template placeholder — "the display name of the nth plot in
// this layer". Deliberately digit-only: a modifier form like `%(7,@LG)` (seen
// live in Hc2 data.opju's Graph40) does NOT match, so it falls through to the
// literal-passthrough branch below instead of being mis-resolved by a guess
// at what the modifier means.
const LEGEND_CODE_RE = /%\((\d+)\)/g;

/** The display name Origin's `%(n)` auto legend substitutes for a bound
 *  curve: the Y column's COMMENT when one is set, falling back to the column
 *  long name, then the short column letter. Validated against the live-COM
 *  PNG oracle on PNR.opj Graph1 (decode-plan #41): its rendered legend reads
 *  "Nuclear SLD" / "700 mT" / "1.5 mT from 700mT" — all column Comments
 *  (`metadata.column_comments`), while the long names are just "rho"/"rhoM".
 *  Columns without a comment keep resolving exactly as before. */
export function curveDisplayName(ds: Dataset, yLetter: string, yIdx: number): string {
  const meta = (ds.data.metadata ?? {}) as Record<string, unknown>;
  const comments = meta.column_comments as Record<string, unknown> | undefined;
  const comment = comments && typeof comments === "object" ? String(comments[yLetter] ?? "") : "";
  return comment || undedupedLabel(ds.data.labels, yIdx, meta.origin_column_labels as unknown[] | undefined) || yLetter;
}

/** Channel `idx`'s label without the `DataStruct` dedupe suffix: two Origin
 *  columns both long-named "Co" import as "Co" and "Co (2)", but Origin's
 *  legend shows the column's own name, "Co", for both (XMCD.opj Signaltonois
 *  book). `rawLabels` is `metadata.origin_column_labels`, the names before
 *  quantized deduped them: the label is replaced by its raw name only when it
 *  is exactly that name plus the " (n)" quantized added. A genuine Origin name
 *  "Run (2)" is its own raw name and survives; with no record, nothing is
 *  stripped (never guess). */
export function undedupedLabel(
  labels: readonly string[],
  idx: number,
  rawLabels?: readonly unknown[],
): string {
  const label = labels[idx] ?? "";
  const raw = Array.isArray(rawLabels) && idx < rawLabels.length ? String(rawLabels[idx]) : undefined;
  return raw !== undefined && raw !== label && label.startsWith(`${raw} (`) && /^ \(\d+\)$/.test(label.slice(raw.length))
    ? raw
    : label;
}

/** Resolve an Origin legend template string (one `legend_labels` entry) to
 *  display text: strip the `\l(n)` swatch marker Origin prepends (our legend
 *  draws its own swatch), then substitute every `%(n)` placeholder with the
 *  nth bound curve's display name (`curveNames[n - 1]`, 1-based to match
 *  Origin's own numbering). A curve name that isn't available (index out of
 *  range, or that curve never resolved to a bound channel) — or any other
 *  code this grammar doesn't recognize (an `@`-modifier, a future variant) —
 *  is left as the original literal text: a wrong guess is worse than showing
 *  the raw code. Hand-typed legend text (no `%(n)`/`\l(n)` at all) passes
 *  through unchanged. Pure — no store/dataset access, so it's unit-testable
 *  on plain strings. */
export function resolveLegendTemplate(
  template: string,
  curveNames: readonly (string | undefined)[],
): string {
  const stripped = template.replace(LEGEND_SWATCH_RE, "");
  return stripped.replace(LEGEND_CODE_RE, (raw, n: string) => curveNames[Number(n) - 1] || raw);
}

/** A legend caption as it may be SHOWN: `resolveLegendTemplate`'s result, or
 *  `undefined` when a substitution code is still in it (an unavailable curve,
 *  an `@`-modifier). The low-level resolver keeps the raw code so nothing is
 *  guessed; a caller given `undefined` leaves the series its own default name
 *  instead of printing `%(7,@LG)` in the legend. */
export function legendCaption(
  template: string,
  curveNames: readonly (string | undefined)[],
): string | undefined {
  const caption = resolveLegendTemplate(template, curveNames);
  return /[%$]\(/.test(caption) ? undefined : caption;
}

/** The legend label a bound curve gets, or `undefined` to keep its default:
 *  its caption (`legendCaption` of its `legend_labels` entry), else its label
 *  without a dedupe suffix when that differs ("Co (2)" -> "Co", B-30). */
export function curveLegendLabel(
  template: string | undefined,
  curveNames: readonly (string | undefined)[],
  labels: readonly string[],
  idx: number,
  rawLabels?: readonly unknown[],
): string | undefined {
  const caption = template ? legendCaption(template, curveNames) : undefined;
  if (caption !== undefined) return caption;
  const plain = undedupedLabel(labels, idx, rawLabels);
  return plain !== (labels[idx] ?? "") ? plain : undefined;
}

/** A readable legend label for a curve that has NO decoded legend entry and
 *  whose Y column carries no long name/comment (so its label would be the raw
 *  `Book2@19: B` sheet reference). Uses only what the payload already has:
 *  - a fit-looking sheet (`sheet_name` / `origin_book_long` mentions "fit") →
 *    "Fit of <parent curve name>" when a curve of the parent book (the part
 *    before `@`) is in the same figure, else "Fit (<sheet long name>)";
 *  - any other `Book@N` sheet → "<parent curve name> (<tab name>)", or "(sheet N)" where the name is unproven, when that
 *    parent curve exists;
 *  - otherwise undefined: leave the original label alone.
 *  `yLabel` is the resolved column label; a bare column letter counts as
 *  "no long name". Pure, so it is unit-testable on plain values. */
export function readableSheetCurveLabel(
  book: string,
  yLetter: string,
  yLabel: string,
  meta: Record<string, unknown>,
  parentName: string | undefined,
): string | undefined {
  const at = book.indexOf("@");
  if (at <= 0) return undefined;
  if (yLabel && yLabel !== yLetter) return undefined; // already has a real name
  const long = String(meta.origin_book_long ?? "");
  const sheet = String(meta.sheet_name ?? "");
  if (/fit/i.test(`${sheet} ${long}`)) {
    return parentName ? `Fit of ${parentName}` : `Fit (${long || sheet})`;
  }
  const n = book.slice(at + 1);
  const tab = String(meta.origin_sheet_name ?? "").trim();
  return parentName && n ? `${parentName} (${tab || `sheet ${n}`})` : undefined;
}
