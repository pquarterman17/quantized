// Spatial multi-panel resolution for an Origin graph window: per-layer panel
// resolution, the frame-coincident double-Y overlay merge (decode-plan
// #36/#54), and the placement handed to `originPanels.computePanelLayout`.
//
// LAZY HALF (bundle headroom slice 1, `plans/BUNDLE_HEADROOM.md`): reached
// only when a >=2-layer figure is applied, so `store/useApp.ts` loads it on
// demand through `store/originApplyLibs.ts`. This module owns the ONLY value
// import of `./originPanels` in the app, so a static import from an eagerly-
// reachable file pulls that module back onto first paint too.

import { NO_RESOLVED_CURVES_REASON } from "./linkedCurvesLite";
import {
  figureChannelSelection,
  figureHasCurveEvidence,
  originFigureAnnotations,
  originLegendState,
  originRegionShades,
} from "./originFigureSelection";
import type { OriginFigureEntry } from "./originFigures";
import { mergedRefLines, panelRefLines } from "./originRefLines";
import { rightTitleLabel, titleHidden } from "./originHiddenTitles";
import { BLANK_TITLE } from "./sharedAxisTitle";
import { strayMarkMoves } from "./originStrayMarks";
import { overlayLegendChannels } from "./originOverlayLegendChannels";
import { overlayCurveLabels, overlayCurveStyles, overlayErrorState } from "./originOverlayFigure";
import { originPanelFmt, withY2PanelFmt } from "./originTickDivide";
import type { SpatialPanel } from "./multipanel";
import { computePanelLayout, framesCoincide, pageNormalizedRect } from "./originPanels";
import { sameAxisRange } from "./originSameRange";
import { ownsYAxis } from "./originSharedAxes";
import { barsBeneath, isMapLayer, pairShapes } from "./originPanelPairs";
import { pairColumns } from "./originPanelPairs";
import { pageLabelsFor, pageValidRects } from "./panelLayout";
import { panelTitleFor } from "./panelTitleSource";
import { omittedCurveLines } from "./originCurveOmissions";
import { statLayerPicks } from "./originStatLayer";
import type { Dataset, OriginFigure, Shape } from "./types";

/** Per-layer dataset + channel selection + fixed axis state for a spatial
 *  multi-panel apply (decode-plan #36), WITHOUT grid placement — pair the
 *  result with `originPanels.computePanelLayout` over the same family's
 *  `figure.frame` quads to get each entry's `row`/`col`. One entry per
 *  `family` member, in the SAME order. A layer that records curves
 *  (`figureHasCurveEvidence`: decoded, or LEFT OUT with a reason) none of
 *  which resolves keeps its cell and draws EMPTY with `emptyNote` (the
 *  single-layer fail-closed rule, ledger B-04): dropping it collapsed the
 *  whole page to one panel (#787 / #791, ledger R-36). Otherwise
 *  all-or-nothing: returns `null` when a layer with NO curve evidence fails to
 *  resolve (no dataset, or nothing to plot), or when no layer draws anything,
 *  so the caller falls back to the single-layer apply. */
export function resolveFigurePanels(
  family: OriginFigureEntry[],
  datasets: Dataset[],
): Omit<SpatialPanel, "row" | "col">[] | null {
  const out: Omit<SpatialPanel, "row" | "col">[] = [];
  // An empty cell plots no column, so any of the page's own books can carry it.
  const fallbackId = family.find((e) => e.datasetId && datasets.some((d) => d.id === e.datasetId))?.datasetId;
  // A page label Origin hangs on one layer but places over another goes to the panel that holds it.
  const { kept, moved } = strayMarkMoves(family.map((e) => e.figure));
  for (const [fi, entry] of family.entries()) {
    const ds = datasets.find((d) => d.id === entry.datasetId);
    // B1: a layer re-pointed at its own overlay (`store/originApplyPanels`)
    // plots every overlay column; book letters do not apply there.
    const found = !ds ? null : ds.data.metadata?.origin_overlay ? overlaySelection(ds, entry) : figureChannelSelection(entry.figure, ds);
    const statPicks = statLayerPicks(entry.figure, ds); // a violin layer: a statistics panel (F-560)
    // a map layer among curve layers keeps its place and says why it is blank: it no longer stops the page (F-1665)
    const map = isMapLayer(entry.figure);
    const empty = !statPicks && (map || (!found && figureHasCurveEvidence(entry.figure)));
    const datasetId = ds?.id ?? (empty ? fallbackId : undefined);
    if (!datasetId || (!found && !empty && !statPicks)) return null;
    const sel = (empty ? null : found) ?? EMPTY_SELECTION;
    const fig = entry.figure;
    const legend = originLegendState(fig, sel.curveChannels);
    out.push({
      sourceFigureIds: [entry.id],
      datasetId,
      ...(empty ? { emptyNote: leftOutNote(entry.figure) } : {}),
      ...(statPicks ? { stat: { picks: statPicks } } : {}),
      xKey: sel.xKey,
      yKeys: sel.yKeys,
      xLim: [fig.x_from, fig.x_to],
      yLim: [fig.y_from, fig.y_to],
      xLog: fig.x_log,
      yLog: fig.y_log,
      // Item B (decode-plan #36 residual, PNR.opj Graph11): distinguish an
      // EXPLICITLY blank decoded x_title ("" — the owner hand-deleted a
      // redundant per-panel label in Origin) from an UNDECODED one
      // (undefined — the field never resolved at all). `null` tells
      // buildOpts to force blank rather than fall back to a synthesized
      // "channel (unit)" label; undefined still auto-derives, unchanged.
      // yAxisLabel is untouched — item B keeps y axes "as-is".
      xAxisLabel: fig.x_title === undefined ? undefined : fig.x_title || null,
      yAxisLabel: fig.y_title || (titleHidden(fig, "y") ? BLANK_TITLE : undefined), // Origin hides it: blank (F-330)
      seriesStyles: sel.styles,
      seriesLabels: sel.labels,
      ...(legend.legendTitle ? { legendTitle: legend.legendTitle } : {}),
      ...(legend.legendFrameXY ? { legendFrameXY: legend.legendFrameXY } : {}),
      ...(legend.legendLook?.order ? { legendOrder: legend.legendLook.order } : {}),
      ...(legend.legendLook?.columns ? { legendColumns: legend.legendLook.columns } : {}),
      errKeys: sel.errKeys,
      ...(sel.errors?.length ? { errors: sel.errors } : {}),
      hiddenChannels: sel.hiddenChannels,
      xStep: fig.x_step ?? null,
      yStep: fig.y_step ?? null,
      ...(fig.text_pt ? { originText: fig.text_pt } : {}),
      // This layer's own tick-label "Divide by" (lib/originTickDivide).
      ...(panelFmt(family, fi) ? { fmt: panelFmt(family, fi) } : {}),
      // Each panel's OWN layer's marks, in that layer's own data coords —
      // annotation_marks are already recorded per-layer, so no coordinate
      // transform is needed (fix #5: multi-panel figures used to drop them).
      annotations: [
        ...originFigureAnnotations([{ ...fig, annotation_marks: kept[fi] }], entry.id),
        ...originFigureAnnotations(
          [{ ...fig, annotation_marks: moved.filter((m) => m.to === fi).map((m) => m.mark) }],
          `${entry.id}-moved`,
        ),
      ],
      // Same per-layer/data-coordinate contract as annotations. This is
      // rendering plumbing for the already-proven Rect* decode, not a new
      // graphic-object interpretation.
      regionShades: originRegionShades([fig], entry.id),
      ...panelRefLines([fig], entry.id),
      // The lines drawn on this layer, in its data units (id prefix as `originDataMarks`: a panel has no user shapes).
      ...(fig.drawn_shapes?.length ? { shapes: fig.drawn_shapes.map((m, i) => drawnShape(m, `figmark-${entry.id}-${i}`)) } : {}),
    });
  }
  return out.every((p) => p.emptyNote) ? null : out;
}

/** The panel's format overrides. A layer that stands over an earlier layer's frame draws its panel on top of that layer's: its
 *  own hidden bottom numbers (Origin draws the base layer's) are not applied, or the opaque panel would cover the base's (F-1173).
 *  `upper`: the layer merged into the panel as its right axis. */
function panelFmt(family: OriginFigureEntry[], fi: number, upper?: OriginFigure): ReturnType<typeof originPanelFmt> {
  const fig = family[fi].figure;
  const over = !!fig.frame && family.slice(0, fi).some((e) => !!e.figure.frame && framesCoincide(e.figure.frame, fig.frame!));
  const hidden = (fig as OriginFigure & { tick_labels_hidden?: string[] }).tick_labels_hidden;
  return originPanelFmt(over && hidden?.includes("x") ? ({ ...fig, tick_labels_hidden: hidden.filter((a) => a !== "x") } as OriginFigure) : fig, upper);
}

/** What an empty cell says: the layer's own left-out lines (a pie layer: why it is not drawn), else the general note. */
function leftOutNote(fig: OriginFigure): string {
  if (isMapLayer(fig)) return `Layer ${fig.layer ?? 1} is a color map, which a page of plot panels cannot draw. To see it, open its own row under this graph in the Library.`;
  const lines = [...new Set(omittedCurveLines(fig))];
  return lines.length ? `Left out of this page: ${lines.join("; ")}` : NO_RESOLVED_CURVES_REASON;
}

/** One drawn object of the page (`figure.drawn_shapes`) as a data-anchored plot shape with the style the file states. */
function drawnShape(m: NonNullable<OriginFigure["drawn_shapes"]>[number], id: string): Shape {
  const { name: _name, head, ...rest } = m;
  return { id, ...rest, anchor: "data", ...(head === "both" ? { look: { hd: "se" as const } } : {}), ...(m.width ? { originWidth: m.width } : {}) };
}

/** A layer whose recorded curves all stay undrawn: no channel (fail closed). */
const EMPTY_SELECTION: NonNullable<ReturnType<typeof figureChannelSelection>> = {
  xKey: null, yKeys: [], styles: {}, labels: {}, errKeys: {}, hiddenChannels: [],
};

/** An overlay dataset's panel selection: every column (of a pair's overlay the layer's own, `pairColumns`), its stamped looks and
 *  captions, error columns as whiskers (`buildOverlayDataset`). */
function overlaySelection(ds: Dataset, { id, figure }: OriginFigureEntry): NonNullable<ReturnType<typeof figureChannelSelection>> | null {
  const errs = overlayErrorState(ds.data);
  const yKeys = ds.data.labels.map((_, i) => i).filter((i) => !errs.errorColumns.includes(i) && (pairColumns(ds.data, id)?.(i) ?? true));
  if (!yKeys.length) return null;
  const curveChannels = overlayLegendChannels(yKeys.length, 0, figure.curves?.length); // plot p is the layer's column p, or not proven
  return {
    xKey: null,
    yKeys,
    ...(curveChannels ? { curveChannels: Object.fromEntries(yKeys.map((c, p) => [p, c])) } : {}),
    styles: overlayCurveStyles(ds.data),
    labels: overlayCurveLabels(ds.data),
    errKeys: errs.errKeys,
    errors: errs.roles,
    hiddenChannels: errs.errorColumns,
  };
}

/** True when `candidate` looks like a genuine Origin double-Y overlay of
 *  `host` — the SAME idiom `doubleYPartner` detects for an exactly-2-layer
 *  graph window, occurring instead as one pair INSIDE a ≥2-layer spatial
 *  multi-panel family (decode-plan #36 residual — the PNR/S7/Book33 repro:
 *  a 3-layer graph rendered as a bogus 1x3 ordinal stack because two of its
 *  layers decode BYTE-IDENTICAL frame quads, which `computePanelLayout`'s
 *  own "frames overlap rather than tile the page" guard read as an
 *  untrustworthy geometry decode for the WHOLE figure). All of the
 *  following must hold, so a false positive never merges two genuinely
 *  separate panels that happen to share a page rectangle:
 *   - both layers' decoded `frame` quads occupy the same page rectangle
 *     (`originPanels.framesCoincide` — near-total MUTUAL overlap, distinct
 *     from the partial/one-sided overlap that still means "untrusted
 *     geometry");
 *   - both resolved to the SAME dataset and both carry at least one curve
 *     (`doubleYPartner`'s own checks; a pair from different books arrives here
 *     on its one overlay dataset, `originPanelPairs.crossBookPairs`);
 *   - their Y ranges are genuinely DIFFERENT (an overlay reads a different
 *     scale than its host; two real panels that happen to decode with
 *     identical frames but the SAME y-range are not a double-Y pair); and
 *   - their X ranges MATCH (an overlay shares its host's x axis; two
 *     independent panels do not). */
function isFrameCoincidentY2Overlay(host: OriginFigureEntry, candidate: OriginFigureEntry): boolean {
  const hf = host.figure;
  const cf = candidate.figure;
  if (!hf.frame || !cf.frame) return false;
  if (!framesCoincide(hf.frame, cf.frame)) return false;
  if (!host.datasetId || !candidate.datasetId || host.datasetId !== candidate.datasetId) return false;
  if ((hf.curves ?? []).length === 0 || (cf.curves ?? []).length === 0) return false;
  if (sameAxisRange(hf.y_from, hf.y_to, hf.y_log, cf.y_from, cf.y_to, cf.y_log) && !ownsYAxis(hf, cf)) return false; // must DIFFER, or be its own right axis
  return sameAxisRange(hf.x_from, hf.x_to, hf.x_log, cf.x_from, cf.x_to, cf.x_log); // must MATCH
}

/** One frame-coincident overlay group within a spatial family, as indices
 *  into that same `family` array. `indices[0]` is the HOST — the group's
 *  lowest Origin `layer` number (mirrors `applyOriginFigure`'s 2-layer
 *  doubleY convention: axis state comes from the lower layer); the rest are
 *  partners in family order, so `indices[1]` is the FIRST partner (the one
 *  a native panel actually merges with — the 2-axis renderer has no 3rd
 *  axis to give a 2nd partner); `indices.slice(2)`, if any, are coincident
 *  layers a native panel can't also carry (see `resolveSpatialPanels`'s
 *  `droppedOverlays`). Length 1 = no coincident overlay at all — an
 *  ordinary standalone panel. */
export interface CoincidentOverlayGroup {
  indices: number[];
}

/** Partition a ≥2-layer spatial family into frame-coincident overlay groups
 *  (decode-plan #54 residual — generalizes the old greedy PAIRWISE
 *  `figureFrameY2Pairs`, which silently left a 3rd coincident layer
 *  unpaired and unmerged: exactly the overlap `computePanelLayout` misreads
 *  as untrusted geometry, forcing the WHOLE figure to the ordinal
 *  fallback). Origin's on-disk model is N free-positioned layers —
 *  "double-Y" is just 2 layers that happen to share a frame, and nothing in
 *  the format caps that at 2 (native ≥3-axis RENDERING stays deliberately
 *  deferred; this only fixes the GROUPING so a 3rd coincident layer no
 *  longer pollutes the layout classifier).
 *
 *  Each group forms around a HOST — the earliest unclaimed member, which
 *  (given `figureLayerFamily`'s layer-ascending sort) is also its
 *  lowest-layer member — and every OTHER unclaimed member that is
 *  frame-coincident with THAT HOST (`isFrameCoincidentY2Overlay`,
 *  unchanged: same dataset, both have curves, X ranges match, Y ranges
 *  differ, frames coincide) joins it. Candidates are tested against the
 *  host only — transitive-FROM-HOST, not a full pairwise closure — which
 *  matches the geometry Origin itself produces: every coincident overlay
 *  layer shares the SAME frame quad as its host (decode-plan #36's
 *  byte-identical-frame finding), so host-coincidence is the whole
 *  relation. A defensive re-sort by actual `layer` value keeps "lowest
 *  layer = host" true even if a caller hands in unsorted order. Layers that
 *  don't pair with anyone come back as their own length-1 group (unlike the
 *  old function, which omitted them entirely). */
export function coincidentOverlayGroups(family: OriginFigureEntry[]): CoincidentOverlayGroup[] {
  const used = new Set<number>();
  const groups: CoincidentOverlayGroup[] = [];
  for (let i = 0; i < family.length; i++) {
    if (used.has(i)) continue;
    const members = [i];
    used.add(i);
    for (let j = i + 1; j < family.length; j++) {
      if (used.has(j) || !isFrameCoincidentY2Overlay(family[i], family[j])) continue;
      members.push(j);
      used.add(j);
    }
    members.sort((a, b) => (family[a].figure.layer ?? 1) - (family[b].figure.layer ?? 1));
    groups.push({ indices: members });
  }
  return groups;
}

/** Combine a resolved host panel with its frame-coincident y2 overlay panel
 *  into ONE panel: the host's own selection stays primary; the y2 panel's
 *  channels/range/log/step move to the secondary axis, mirroring
 *  `applyOriginFigure`'s 2-layer double-Y apply (`yKeys` becomes the union
 *  so the y2 channels still render; `y2Keys` tags which of them are
 *  secondary). The y2 side's own annotation marks — built untagged by
 *  `resolveFigurePanels` (a lone panel has no secondary axis to tag onto) —
 *  are re-tagged `axis: 1` here. `y2AxisLabel` prefers the y2 layer's
 *  decoded `y2_title` (Origin's own secondary-axis title text — "decoded
 *  but not yet wired" per `types.ts`; this is that wiring) over its
 *  `y_title` (the field the existing 2-layer apply reads, which is often
 *  blank on a real y2 layer — the PNR/S7/Book33 repro's layer 3 is exactly
 *  this: `y_title: ""`, `y2_title: "Magnetic SLD …"` — so preferring
 *  `y2_title` costs nothing when it's unset). */
function mergePanelWithY2(
  host: Omit<SpatialPanel, "row" | "col">,
  y2: Omit<SpatialPanel, "row" | "col">,
  y2Figure: OriginFigure,
  fmt: SpatialPanel["fmt"],
): Omit<SpatialPanel, "row" | "col"> {
  const legendTitle = host.legendTitle ?? y2.legendTitle;
  const legendFrameXY = host.legendFrameXY ?? y2.legendFrameXY;
  const legendOrder = [...(host.legendOrder ?? host.yKeys), ...(y2.legendOrder ?? y2.yKeys)]; // the host's rows first, as without an order
  const legendColumns = host.legendColumns ?? y2.legendColumns;
  const { fmt: _alone, ...rest } = host; // the host's sides alone: the pair's are in `fmt`
  const shapes = pairShapes(host, y2);
  return {
    ...rest,
    ...(shapes.length ? { shapes } : {}),
    xAxisLabel: host.xAxisLabel || y2.xAxisLabel || host.xAxisLabel, // the upper layer's X title when the lower has none
    ...(fmt ? { fmt } : {}),
    sourceFigureIds: [...(host.sourceFigureIds ?? []), ...(y2.sourceFigureIds ?? [])],
    yKeys: barsBeneath([...host.yKeys, ...y2.yKeys.filter((k) => !host.yKeys.includes(k))], y2.yKeys, y2Figure),
    seriesStyles: { ...host.seriesStyles, ...y2.seriesStyles },
    seriesLabels: { ...host.seriesLabels, ...y2.seriesLabels },
    ...(legendTitle ? { legendTitle } : {}),
    ...(legendFrameXY ? { legendFrameXY } : {}),
    ...(host.legendOrder || y2.legendOrder ? { legendOrder } : {}),
    ...(legendColumns ? { legendColumns } : {}),
    y2Keys: y2.yKeys,
    y2Lim: y2.yLim,
    y2Log: y2.yLog,
    y2Step: y2.yStep,
    y2AxisLabel: rightTitleLabel(y2Figure),
    annotations: [
      ...(host.annotations ?? []),
      ...(y2.annotations ?? []).map((a) => ({ ...a, axis: 1 as const })),
    ],
    regionShades: [
      ...(host.regionShades ?? []),
      ...(y2.regionShades ?? []).map((shade) => ({ ...shade, axis: 1 as const })),
    ],
    ...mergedRefLines(host.refLines, y2.refLines),
  };
}

/** Full spatial multi-panel resolution for `applyOriginFigure` (decode-plan
 *  #36, residual fix — PNR/S7/Book33 repro; #54 residual — generalized past
 *  pairs): resolves every family member (`resolveFigurePanels`,
 *  all-or-nothing — unchanged), then collapses each frame-coincident
 *  overlay GROUP (`coincidentOverlayGroups`, arbitrary size — a real Origin
 *  figure is N free-positioned layers, not a hardcoded pair) into ONE
 *  merged panel (`mergePanelWithY2`, host + its first partner — the native
 *  2-axis renderer has no 3rd axis for a 2nd partner) BEFORE handing frames
 *  to `originPanels.computePanelLayout` — so a coincident layer's frame
 *  never reaches the clusterer as its own cell (the bug: layers occupying
 *  the SAME page rectangle tripped `computePanelLayout`'s own "frames
 *  overlap rather than tile the page" bail-out for the WHOLE figure,
 *  collapsing a real spatial layout to a 1xN ordinal stack). A group of
 *  3+ merges host+first-partner and DROPS the rest — counted in
 *  `droppedOverlays` — rather than rendering them wrong or re-polluting the
 *  layout; the dropped members' figure-entry ids still land in the merged
 *  panel's `sourceFigureIds` (provenance only, never branched on) so a
 *  caller can point the user at the figure's saved preview/Graph Builder
 *  fallback for the full picture. `computePanelLayout` remains a strict
 *  tiled-grid classifier; genuine overlap among the remaining frames is
 *  accepted only through independently validated page rectangles. Returns
 *  `null` when `resolveFigurePanels` does. `layout` distinguishes trusted
 *  tiled geometry, trusted full-page overlap/inset geometry, and the ordinal
 *  fail-closed fallback; `spatial` retains the legacy tiled-only signal. */
export function resolveSpatialPanels(
  family: OriginFigureEntry[],
  datasets: Dataset[],
): {
  panels: SpatialPanel[];
  spatial: boolean;
  layout: "tiled" | "page" | "ordinal";
  /** Frame-coincident layers a native 2-axis panel couldn't also carry (a
   *  group of 3+ merges host+first-partner only) — 0 when every coincident
   *  layer fit. Provenance for these still lands in the merged panel's
   *  `sourceFigureIds`. */
  droppedOverlays: number;
  /** Those layers, to be named (lib/originLeftOutLayers). */
  dropped: OriginFigure[];
} | null {
  const all = resolveFigurePanels(family, datasets);
  if (!all) return null;
  const everyLayer = family; // a folded overlay's labels still belong to its host panel
  const { family: kept, resolved } = foldEmptyOverlays(family, all);
  family = kept;
  const groups = coincidentOverlayGroups(family);
  const gone: OriginFigure[] = [];
  const reducedIndices: number[] = [];
  const reducedPanels: Omit<SpatialPanel, "row" | "col">[] = [];
  for (const { indices } of groups) {
    const [hostIndex, y2Index, ...dropped] = indices;
    reducedIndices.push(hostIndex);
    if (y2Index == null) {
      reducedPanels.push(resolved[hostIndex]);
      continue;
    }
    const upper = family[y2Index].figure;
    const fmt = withY2PanelFmt(panelFmt(family, hostIndex, upper), upper, family[hostIndex].figure);
    const merged = mergePanelWithY2(resolved[hostIndex], resolved[y2Index], upper, fmt);
    if (dropped.length === 0) {
      reducedPanels.push(merged);
      continue;
    }
    gone.push(...dropped.map((i) => family[i].figure));
    reducedPanels.push({
      ...merged,
      sourceFigureIds: [...(merged.sourceFigureIds ?? []), ...dropped.map((i) => family[i].id)],
    });
  }
  const page = family[0].figure.page ?? null;
  const frames = reducedIndices.map((i) => family[i].figure.frame ?? null);
  // A layer may stand PARTLY off its page (F-370: the page size now decodes for such a page, and a layer
  // wholly off it has left the family). `computePanelLayout` reads a frame past its page as a mismatched
  // decode and stacks every panel in one column, so it gets no page then: the frames tile as they stand. The page
  // fit is NOT refused for it: the panel is drawn at its true place and cut at the page edge (F-373,
  // `pageNormalizedRect` / lib/originPanels), unless the cut would take its y axis or over half of its plot.
  const overshoots = page != null && frames.some((f) => f != null && (f.right > page.width * 1.1 || f.bottom > page.height * 1.1));
  const layout = computePanelLayout(frames, overshoots ? null : page);
  // The full-PAGE aspect + per-panel page-normalized rect for the "page" fit
  // (#54 Stage 2) — distinct from `frameRect`/`layoutAspect`, which discard the
  // page's margins by normalizing to the frames' bounding box (PR #47).
  const pageAspect = page && page.width > 0 && page.height > 0 ? page.width / page.height : undefined;
  const panels: SpatialPanel[] = reducedPanels.map((p, pos) => {
    const pageRect = pageNormalizedRect(family[reducedIndices[pos]]?.figure.frame, page);
    const pageLabels = pageLabelsFor(p.sourceFigureIds, everyLayer);
    const title = panelTitleFor(p.sourceFigureIds, everyLayer);
    return {
      ...p,
      row: layout.placements[pos]?.row ?? pos,
      col: layout.placements[pos]?.col ?? 0,
      frameRect: layout.placements[pos]?.rect,
      ...(layout.placements[pos]?.inset ? { inset: layout.placements[pos].inset } : {}),
      layoutAspect: layout.aspectRatio,
      ...(pageRect ? { pageRect } : {}),
      ...(pageAspect != null ? { pageAspect } : {}),
      ...(page?.resx ? { originWidthIn: page.width / page.resx } : {}),
      ...(pageLabels.length ? { pageLabels } : {}),
      ...(title ? { title } : {}),
    };
  });
  // Overlap is invalid for the tiled-frame clusterer but valid (and required)
  // for Origin insets/free-positioned layers. If every layer has a trusted
  // full-page rectangle, preserve that composition in page mode instead of
  // mislabelling it as undecoded and flattening it to an ordinal stack.
  // A trusted page with an inset keeps page mode (each layer at its exact page
  // rectangle); the inset-in-its-parent's-cell grid is only for a page whose
  // size did not decode, where page mode has no rectangles to use.
  const pageOk = pageAspect != null && pageValidRects(panels) != null;
  const layoutKind =
    pageOk && (!layout.spatial || panels.some((p) => p.inset)) ? "page" : layout.spatial ? "tiled" : "ordinal";
  // An empty cell (`emptyNote`) keeps a DECODED page layout (ledger R-36); in
  // the ordinal fallback there is no layout to keep, so the caller's
  // single-layer apply stands, as before.
  if (layoutKind === "ordinal" && panels.some((p) => p.emptyNote)) return null;
  return { panels, spatial: layout.spatial, layout: layoutKind, droppedOverlays: gone.length, dropped: gone };
}

/** An EMPTY layer (`emptyNote`) drawn in the SAME frame as a layer that
 *  draws is an overlay of it (SOP_meas Graph14 L6 / Graph40 L5, L9: sideways
 *  bars over another layer's plot): it is not a cell of its own, so it joins
 *  that layer's panel as provenance only (`sourceFigureIds`) and never reaches
 *  the layout. Kept as a cell it overlapped its host and pushed the page into
 *  the ordinal fallback (ledger R-36). */
function foldEmptyOverlays(
  family: OriginFigureEntry[],
  resolved: Omit<SpatialPanel, "row" | "col">[],
): { family: OriginFigureEntry[]; resolved: Omit<SpatialPanel, "row" | "col">[] } {
  const host = (i: number): number => {
    const f = family[i].figure.frame;
    if (!resolved[i].emptyNote || !f) return -1;
    return family.findIndex((e, j) => !resolved[j].emptyNote && !!e.figure.frame && framesCoincide(f, e.figure.frame));
  };
  const hosts = family.map((_, i) => host(i));
  const out = resolved.map((p, i) => {
    const folded = family.filter((_, j) => hosts[j] === i).map((e) => e.id);
    return folded.length ? { ...p, sourceFigureIds: [...(p.sourceFigureIds ?? []), ...folded] } : p;
  });
  return {
    family: family.filter((_, i) => hosts[i] < 0),
    resolved: out.filter((_, i) => hosts[i] < 0),
  };
}

/** Info-toast wording for `applyOriginFigure`'s spatial branch (#54
 *  residual) — one line per condition the apply couldn't render exactly as
 *  decoded: the ordinal fallback (page geometry not decoded, unchanged
 *  wording) and/or `leftOut`, the line that names the coincident layers a
 *  2-axis panel can't also carry (`lib/originLeftOutLayers.tooManyAxesNotice`).
 *  Both can fire together; `[]` means the apply rendered cleanly. Pulled out
 *  of `useApp.applyOriginFigure` so the store's per-condition toast wiring
 *  stays a one-line loop (store-size ratchet). */
export function spatialApplyNotices(
  layout: "tiled" | "page" | "ordinal",
  panelCount: number,
  leftOut: string | null,
): string[] {
  const out: string[] = [];
  if (layout === "ordinal") {
    out.push(`applied ${panelCount} panels stacked in layer order — page geometry not decoded`);
  }
  if (leftOut) out.push(leftOut);
  return out;
}
