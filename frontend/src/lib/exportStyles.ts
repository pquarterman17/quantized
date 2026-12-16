// Build per-series style specs for the publication export, in plotted (display)
// order, so the matplotlib figure matches the on-screen uPlot styling. Colors are
// resolved to hex (matplotlib can't parse OKLCH tokens); width/line/marker come
// straight from the per-channel overrides. Aligns 1:1 with the route's y_keys.

import { resolveToHex } from "./color";
import { defaultMarkerSize } from "./markerDensity";
import type { ExportSeriesStyle } from "./publicationStyles";
import type { SeriesStyle } from "./types";
import { resolveSeriesStyle, seriesColor, withSubgroup } from "./seriesStyleCycle";
import { validDash, validDashList } from "./dashList";
import { copyLook } from "./symbolLook";
import { cleanColorScale, colorScaleWire } from "./colorScale";
import { sizeFixedWire } from "./sizescatter";
import { validLineAlpha } from "./lineAlpha";
import { lineStyleSpec } from "./lineStyleSanitize";
import { lookWire } from "./barLookWire";
import { readVectors } from "./vectorGeometry";
import { kindsWire } from "./barKindsWire";
import { dropWire, validAlpha, validEvery, validText, validTextSize } from "./symbolSanitize";

export type { ExportSeriesStyle } from "./publicationStyles";

/** `plotted` = the channel indices being drawn (yKeys ?? all channels), in order.
 *  Returns one spec per series (null = no styling → matplotlib defaults).
 *
 *  `positions` is the CANVAS' display position for each entry of `plotted`;
 *  `null`/absent means "`plotted` IS the display order" (plain 0,1,2,…), which
 *  is true for every producer whose list is not hidden-filtered against a
 *  wider canvas list (`legacyFigure`, `useGraphTemplates`, `plotSpecFigure`,
 *  and the spatial page panel, whose cell canvas filters the same way it does).
 *  It matters because `lib/figureSpec.ts`'s `plotted` IS hidden-FILTERED while
 *  the canvas keeps hidden series in place with `show:false`: without the
 *  canvas' positions, hiding one series slides every later one down a palette
 *  slot in the PDF but not on screen (BUG-015). Positions are therefore NOT
 *  opt-in — this function colours by display position always.
 *
 *  `cycle` (P3.3, `lib/seriesStyleCycle.ts`) is the separate, opt-in half: the
 *  auto dash/marker cycle, which a producer turns on only when its live canvas
 *  is cycling the same series at the same positions. It rides the SAME
 *  positions, so screen and PDF cannot disagree about which slot a series is
 *  in; `false` (the default) is byte-identical to what this function did
 *  before the cycle existed.
 *
 *  `grouped` (BUG-016) says this request carries `group_col`, so the backend
 *  will expand every entry of this list onto one synthetic series PER LEVEL of
 *  the group column (`calc.figure_group_styles`). Every other key survives that
 *  expansion unchanged, because the canvas hands each level the SAME channel
 *  style object (`Stage/usePlotPayload.ts`'s `styleList` over
 *  `plotGroupSplit.groupSplitChannelMap`) -- but a PALETTE colour does not, and
 *  that is the whole reason for this flag. `seriesColor` returns an explicit
 *  `style.color` at every position and otherwise the palette slot at the
 *  series' OWN display position, and a grouped canvas' display positions are
 *  per-LEVEL: measured, a channel with no colour draws its three levels
 *  `--series-1`, `--series-2`, `--series-3`. One channel-aligned entry cannot
 *  say that, so a palette-derived colour is OMITTED rather than sent -- sending
 *  it would paint every level the channel's one slot, which is neither what the
 *  canvas draws nor what the pre-BUG-016 export did. With no `color` key
 *  matplotlib's own cycle colours the levels, exactly as before. An EXPLICIT
 *  colour IS still sent: the canvas gives that one to every level too.
 *
 *  Which of the two a `color` came from is RECORDED on the entry as
 *  `colorDerived` (BUG-016 round 3) rather than inferred later, because an
 *  array that gets pinned into a document outlives the palette and the display
 *  positions it was resolved against. `toWireSeriesStyles` below reads that
 *  flag and removes it; nothing else should. */
export function buildExportStyles(
  plotted: number[],
  seriesStyles: Record<number, SeriesStyle>,
  positions: readonly number[] | null = null,
  cycle: boolean | number = false,
  grouped = false,
): (ExportSeriesStyle | null)[] {
  const pos: readonly number[] = positions ?? plotted.map((_ch, i) => i);
  return plotted.map((ch, i) => {
    // The EFFECTIVE style — the stored per-channel style plus the P3.3 auto
    // dash/marker cycle when this producer opted in. This is the ONE reason the
    // export cannot diverge from the canvas: `uplotOpts.buildOpts` calls the
    // same `resolveSeriesStyle` against the same display-position list, so the
    // backend never learns that a cycle exists — it just receives an ordinary
    // explicit `line`/`marker_shape` and renders it (the faceted-styling
    // attempt that shipped a screen-only change is FEATURE-001 in
    // plans/BUGS_AND_ISSUES.md; this is the shape that avoids repeating it).
    const st = resolveSeriesStyle(seriesStyles[ch], i, cycle ? withSubgroup(pos, cycle) : null);
    const spec: ExportSeriesStyle = {};
    // `?? i` keeps a short/ragged `positions` degrading to the plotted index
    // instead of `seriesColor(undefined)` indexing SERIES_VARS[NaN] and
    // painting every such series the hardcoded fallback. Defensive only: the
    // one non-null producer builds it with `plotted.length` entries.
    // BUG-016: a grouped request sends only an EXPLICIT colour (see `grouped`
    // above) -- `seriesColor`'s palette fallback is position-derived and this
    // list's positions are channels, not the levels the renderer draws.
    const chosen = Boolean(st?.color);
    const hex = grouped && !chosen ? null : resolveToHex(seriesColor(pos[i] ?? i, st));
    if (hex) {
      spec.color = hex;
      // BUG-016 round 3: record WHICH of the two `seriesColor` branches paid
      // for that hex, here, where the answer is known for certain. Everything
      // downstream -- a saved FigureDoc, a graph style template, a promoted
      // FigureDocument's `publication.seriesStyles` -- only ever sees the
      // resolved hex, and round 2 proved that hex cannot be classified after
      // the fact: the palette it was resolved against is gone the moment the
      // theme or the preset changes. Removed again at the wire boundary by
      // `toWireSeriesStyles`, so no request carries it.
      spec.colorDerived = !chosen;
    }
    if (st?.width != null) spec.width = st.width;
    if (st?.line && (st.line !== "custom" || validDashList(st.dash))) spec.line = st.line;
    if (validDash(st?.line, st?.dash)) spec.dash = st!.dash;
    if (st?.marker) {
      spec.marker = true;
      if (st.markerSize != null) spec.marker_size = st.markerSize;
      // Without this the backend's marker-shape table is unreachable and every
      // exported marker is a filled circle, whatever shape the canvas drew
      // (`uplotOpts.ts` honours `markerShape`; `calc/figure.py` did not).
      // Emitted here rather than at a call site so every producer of export
      // styles gets it — spatialPageExport, legacyFigure, useGraphTemplates
      // and plotSpecFigure all route through this one builder.
      if (st.markerShape) spec.marker_shape = st.markerShape;
    }
    // Gap audit 2 #6: open symbols and error-bar styling. `marker_fill` rides
    // outside the `marker` branch: a default-trace marker is hollow on the
    // canvas too (`markers.seriesPoints`), and the backend applies it only
    // where it draws a marker.
    if (st?.markerFill) spec.marker_fill = st.markerFill;
    const eb = st?.errorBar;
    if (eb?.cap != null) spec.error_cap = eb.cap;
    if (eb?.width != null) spec.error_width = eb.width;
    const ebHex = eb?.color ? resolveToHex(seriesColor(pos[i] ?? i, { color: eb.color })) : null;
    if (ebHex) spec.error_color = ebHex;
    if (eb?.band) spec.error_band = true; // gap audit 4 G8
    if (eb?.box) spec.error_box = true; // item 24
    const vec = st?.vectors ? readVectors(st) : null;
    if (vec) Object.assign(spec, { vectors: vec }); // item 55: wire-only like `hist`; the columns are channel indices the server resolves (`calc/figure_vectors`)
    if (st?.hist) Object.assign(spec, { hist: st.hist }); // F-255: wire-only, binned by calc/figure_hist (not an ExportSeriesStyle key: it is never persisted)
    if (st?.rampRank != null) spec.ramp_rank = st.rampRank; // G1: greyscale greys in the gradient's order
    // Gap audit 4 G10: edge / fill colours resolved to hex like the error colour;
    // `marker_every` > 1 only (1 is every point, the default).
    for (const [k, c] of [["marker_edge", st?.markerEdge], ["marker_face", st?.markerFillColor]] as const) {
      const h = c ? resolveToHex(seriesColor(pos[i] ?? i, { color: c })) : null;
      if (h) spec[k] = h;
    }
    if (validAlpha(st?.markerAlpha)) spec.marker_alpha = st.markerAlpha;
    if (validEvery(st?.markerEvery)) spec.marker_every = st.markerEvery;
    if (validText(st?.markerText)) Object.assign(spec, { marker_text: st.markerText, ...(validTextSize(st.markerTextSize) ? { marker_text_size: st.markerTextSize } : {}) }); // item 24
    if (st) copyLook(st, spec, "out"); // item 55: a shape, an edge width, a text look
    if (st?.markerTextFrom != null && typeof st.markerTextFrom !== "number") spec.marker_text_from = st.markerTextFrom; // item 24: a template keeps the source (a column INDEX is one sheet's layout)
    // Plan item 17 line polish, only where the canvas draws it (`lineStyleApplies`).
    const polish = lineStyleSpec(st);
    if (polish?.gap) spec.symbol_gap = polish.gap;
    if (polish?.front) spec.line_front = true;
    if (polish?.sep) spec.double_line = polish.sep;
    if (polish?.sep && polish.kind !== "thin-thin") spec.double_kind = polish.kind;
    if (validLineAlpha(st?.lineAlpha) && !st?.bars && st?.width !== 0) spec.line_alpha = st.lineAlpha; // item 55: a line only
    if (st?.fill && st.fill !== "none") spec.fill = st.fill;
    if (st?.step) spec.step = st.step;
    // Gap audit 3 N5/N6 (`size_by` stays a channel index; the backend resolves it). The glyph
    // rides with it: a size-by series draws its points whether or not `marker` is on.
    if (st?.sizeBy != null) Object.assign(spec, { size_by: st.sizeBy, size_range: st.sizeRange, marker_shape: st.markerShape }, sizeFixedWire(st)); // wave 53: + the fixed range and the square root
    if (st?.dropLines) Object.assign(spec, { drop_lines: st.dropLines }, dropWire(st)); // wave 53: + colour, width, dash, every n-th
    if (st?.rug) Object.assign(spec, { rug: st.rug, rug_length: st.rugLength, rug_opacity: st.rugOpacity }); // item 20
    if (st?.connect) spec.connect = st.connect;
    if (st?.bars) spec.bars = st.bars;
    if (st && (st.bars || st.fill || st.hist)) Object.assign(spec, lookWire(st, pos[i] ?? i)); // wave 50: fill, pattern, border, bar width
    if (st) Object.assign(spec, kindsWire(st, pos[i] ?? i)); // wave 52: fill baseline, 100 % stack, side by side
    if (st?.stack) spec.stack = true;
    if (st?.stack && st.stackTotal) spec.stack_total = true; // item 24
    if (st?.float) spec.float = st.float; // floating column: low / high end (calc.figure_bars.floating_series)
    if (st?.colorBy != null) {
      spec.color_by = st.colorBy;
      spec.colormap = st.colormap ?? "viridis";
      const look = cleanColorScale(st.colorScale); // wave 53: palette, range, levels, colours beyond it, the key
      if (look) spec.color_scale = colorScaleWire(look, st.colormap ?? "viridis");
    }
    return Object.keys(spec).length > 0 ? spec : null;
  });
}

/**
 * The ONE boundary between a stored style array and a request's
 * `series_styles` (BUG-016 round 3). Every producer of the wire field runs its
 * array through this: `figureSpecSeries.resolveSeriesPresentation` (the
 * canonical document path, both the derived and the PINNED branch),
 * `figurebuilder/legacyFigure.buildLegacyFigureSpec`, and
 * `spatialPageExport`. It does three things, and the first is why it exists.
 *
 * 1. A GROUPED request never sends a DERIVED colour. The backend expands each
 *    `y_keys`-aligned entry onto one synthetic series per LEVEL of the group
 *    column (`calc.figure_group_styles`), and the canvas colours those levels
 *    by their OWN display positions (`--series-1/2/3` for three levels,
 *    measured). One channel-aligned entry cannot say three colours, so sending
 *    the channel's slot paints every level that single hue — worse than the
 *    pre-BUG-016 export, which at least cycled. An EXPLICIT colour IS always
 *    sent: the canvas gives that one to every level too.
 *
 * 2. The provenance flag itself is removed, on every request, grouped or not.
 *    `ExportSeriesStyle.colorDerived` is a document field, not a wire field.
 *
 * WHY PROVENANCE AND NOT A COMPARISON (round 2's approach, retired here).
 * Round 2 classified a pinned colour by re-resolving `seriesColor` at export
 * time and calling the entry derived when the two hexes matched. Both inputs
 * to that comparison are the CURRENT state, not the pin's:
 *   - the palette. `--series-N` is redefined by every theme flip
 *     (`styles/colors.css`), by all five presets (`lib/palettes.ts`) and, for
 *     slot 1, by an accent switch. After any of those, every derived colour
 *     failed the equality, was read as "chosen", and shipped — the round-1
 *     one-hue regression, whole.
 *   - the position. The comparison was fed THIS request's display positions
 *     (`figureSpec.ts`'s BUG-015 canvas positions), while a pinned array is
 *     built in plain index order by every one of its producers. Measured
 *     divergences: `allowExplicitXAsY` (which
 *     `buildFigureSpecFromDocument` passes unconditionally) moves the doc's
 *     positions to `[1,0]`; hiding a channel after the pin shifts the rest.
 * Recording the answer at the producer removes both inputs from the question.
 *
 * PRE-PROVENANCE ARRAYS FAIL CLOSED HERE (round 5). An array whose entry
 * carries NO flag was pinned by a build that predates the key, and which of
 * the two its colour is cannot be recovered: the palette a pin was taken under
 * is persisted in no document. Round 3 guessed at this boundary (a palette
 * comparison, re-run per request under whatever theme was installed then) and
 * round 4 moved the same guess to LOAD, where a document opened under the
 * wrong theme was misclassified and the next save froze it. Neither guess had
 * the information. So an absent flag is UNVOUCHED, not "probably derived" and
 * not "probably chosen": on a GROUPED request its colour is omitted, because
 * sending an unvouched colour paints every level one hue (round 1's
 * regression, "worse than the bug") while omitting it falls back to
 * matplotlib's cycle, which is what the pre-BUG-016 export did. FLAT requests
 * are untouched either way, so a legacy figure exported flat still carries
 * every colour it always did.
 *
 * The residual that leaves — a pre-provenance document's CHOSEN colours do not
 * reach a GROUPED export — is retired by RE-PINNING the figure, which runs
 * `buildExportStyles` again and records the real answer. Loading and re-saving
 * do NOT retire it: the sanitizers deliberately add nothing
 * (`publicationStyles.sanitizeExportSeriesStyles`).
 *
 * 3. A marker with no `marker_size` (an Inspector "Markers" box or Scatter
 *    trace, a Graph Builder Line + markers / Scatter mark, a pinned or imported
 *    array) is sent at `markerDensity.defaultMarkerSize(rows)`, the size the canvas draws
 *    it (`rows` = the plotted row count; absent = the preferred size), instead of leaving the backend to fall back to the style preset's
 *    `marker_size` (4 pt on "aps", 10 on "poster"). Screen px are read as
 *    points, the rule an explicit width or marker size already follows, and
 *    the rule `exportDefaultTrace` applies to a default-trace marker. Done here,
 *    not in `buildExportStyles`, so a stored document keeps "no size" and
 *    every producer of the wire field gets it. A `color_by` entry is left
 *    alone (a colour-mapped scatter, sized by its own path on both sides).
 *    Shared fixture: `tests/fixtures/wire/default_trace.json`.
 *
 * Every OTHER array reaching this boundary was minted by a producer that
 * records provenance: `buildExportStyles` above (so the Figure Builder pin,
 * the Graph Builder handoff through `plotSpecFigure.stylesForMark`,
 * `useGraphTemplates.saveStyleTemplate`, `spatialPageExport` and
 * `figureSpecSeries`' derived branch all carry it) and
 * `originTemplate.sanitizeImportedTemplate`, whose decoded hexes are chosen by
 * construction.
 * See plans/BUGS_AND_ISSUES.md, BUG-016 round 5.
 *
 * Returns the caller's own array by reference when nothing changed.
 */
export function toWireSeriesStyles(
  styles: (ExportSeriesStyle | null)[],
  grouped: boolean,
  rows?: number,
): (ExportSeriesStyle | null)[] {
  let changed = false;
  const out = styles.map((style) => {
    if (!style) return style;
    const provenance = style.colorDerived;
    // `?? true` is the UNVOUCHED rule above — absent means the colour cannot
    // be vouched for, and a grouped request must not ship one it cannot. The
    // rule is deliberately the same for a flag that was never written and one
    // that was dropped as malformed: neither is the document's word.
    const dropColor = grouped && style.color !== undefined && (provenance ?? true);
    // Rule 3: a sizeless marker is named at the canvas' size.
    const sizeless = style.marker === true && style.marker_size == null && style.color_by == null;
    if (provenance === undefined && !dropColor && !sizeless) return style;
    changed = true;
    const rest: ExportSeriesStyle = { ...style };
    delete rest.colorDerived;
    if (dropColor) delete rest.color;
    if (sizeless) rest.marker_size = defaultMarkerSize(rows);
    // An emptied entry collapses to `null`, not `{}` — `buildExportStyles`'
    // own trailing rule, and the shape the backend reads as "no styling".
    return Object.keys(rest).length > 0 ? rest : null;
  });
  return changed ? out : styles;
}
