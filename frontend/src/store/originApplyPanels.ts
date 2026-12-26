// The spatial multi-panel half of the Origin-figure apply (decode-plan #36),
// split out of `store/originApplyRun.ts` for the 500-line ceiling, plus the
// per-layer overlays that let a multi-layer window whose layers plot several
// books each keep every panel (B1: "Fixed Lambdas SI" Graph5/6, two stacked
// layers of 4 and 6 books, used to show only the clicked layer).
//
// Lazy like its caller: only `originApplyRun.ts` imports it, so it rides the
// same on-demand chunk (`store/originApplyLibs.ts`).

import { spatialComposition } from "../lib/composition";
import { coveredLegendPanels } from "../lib/originLegendCovered";
import { figureLabel, figureLayerFamily, type OriginFigureEntry } from "../lib/originFigures";
import { hostedLayerGroup } from "../lib/originHostedLayers";
import { multiYLayerGroup } from "../lib/originMultiYLayers";
import { buildOverlayDataset, originOverlayDataset, overlayBooks, overlayY2Columns, topAxisPatch } from "../lib/originOverlayFigure";
import { needsOwnColumns, withoutOwnColumns } from "../lib/originXAsY";
import { FIGURE_MARK_PREFIX, FIGURE_NOTE_PREFIX, keepOwnObjects } from "../lib/originDataMarks";
import { originDividePatch } from "../lib/originTickDivide";
import { coveredLayerNotice, crossBookPairs, isMapLayer, otherHalf } from "../lib/originPanelPairs";
import { tooManyAxesNotice } from "../lib/originLeftOutLayers";
import { refLinePatch, refLinesLeftOut } from "../lib/originRefLines";
import { pageSetupFromDecoded } from "../lib/pageGeometry";
import type { Dataset, DataStruct } from "../lib/types";
import { lit } from "../lib/macro";
import { duplicatedArrangements, focusOpenPage, handoffArrangements, windowShowingPage } from "../lib/windowArrangement";
import { nextDatasetId } from "./idSeq";
import { figureWindow, pairWindow } from "./originApplyWindow";
import type { OriginApplyLibs } from "./originApplyLibs";
import { forwardDirection } from "../lib/originAxisDirection";
import { startOriginView } from "./originApplyReset";
import { ORIGIN_FIGURE_AXIS } from "./originApplyState";
import { toast } from "./toasts";
import { pageHere, pageLayers, showPage } from "./originPageHere";
import { registerArrangements } from "./windowArrangementsLazy";
import type { AppState } from "./useApp";

registerArrangements({ duplicatedArrangements, focusOpenPage, handoffArrangements, windowShowingPage }); // focus switches keep each window's page from now on (store/windowArrangementsLazy.ts)

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** The one overlay dataset of each cross-book double-Y pair of the page (`crossBookPairs`), keyed by both layers' ids; its
 *  source and entry are the LOWER layer. A pair whose rows differ, or one layer of which has no column to draw, gets none.
 *  `saved`: a reopened project, whose pages are rebuilt from the overlays it holds. One saved before pairs were merged
 *  holds none for the pair and keeps its two panels. */
function pairOverlays(family: OriginFigureEntry[], siblings: Dataset[], datasets: Dataset[], saved: boolean): Map<string, Dataset> {
  const out = new Map<string, Dataset>();
  // The two halves of a split layer are ONE panel: where either would draw through an overlay of its own (a plot range, a
  // worksheet filter, a masked cell), both take one pair overlay, or the upper half's opaque panel hides the lower one's curves.
  const alone = (m: OriginFigureEntry): boolean => {
    const win = figureWindow(m.figure, datasets.find((d) => d.id === m.datasetId), false);
    return !!win.refusal || !!buildOverlayDataset(m.figure, siblings, undefined, !!win.rowRange, undefined, win.rowRange);
  };
  const halves = (low: OriginFigureEntry, up: OriginFigureEntry): boolean =>
    !!low.figure.second_y_pair && !!up.figure.second_y_pair && (saved || alone(low) || alone(up));
  for (const [low, up] of crossBookPairs(family, halves)) {
    const existing = ownOverlay(low, datasets);
    // a reopened page takes the overlay the project holds as it is: a source book may be gone since
    if (saved) {
      if (existing?.data.metadata?.origin_overlay_right === up.id) out.set(low.id, existing).set(up.id, existing);
      continue;
    }
    const win = pairWindow([low.figure, up.figure], datasets.find((d) => d.id === low.datasetId));
    const data = win.refusal ? null : buildOverlayDataset(low.figure, siblings, up.figure, !!win.rowRange && !!low.figure.second_y_pair && !!up.figure.second_y_pair /* a split layer's window only */, undefined, win.rowRange);
    if (!data || !(overlayY2Columns(data)[0] > 0)) continue;
    const ds = panelOverlay(low, data, existing, { origin_overlay_right: up.id });
    out.set(low.id, ds).set(up.id, ds);
  }
  return out;
}

const ownOverlay = (member: OriginFigureEntry, datasets: Dataset[]): Dataset | undefined => datasets.find((d) => {
  const meta = d.data.metadata ?? {};
  return meta.origin_overlay_source === member.id && meta.origin_overlay_entry === member.id;
});

/** `data` as `member`'s own overlay. `origin_overlay_panel` marks it as rebuilt by EVERY apply of its window (the re-apply
 *  discard check, `confirmOriginReapplyDiscard`, asks for it), `origin_overlay_joined` names the layers it was built for
 *  when they are drawn as one (`originPageRebuild`, which may meet an older file's overlay of the first layer alone). */
function panelOverlay(member: OriginFigureEntry, data: DataStruct, existing: Dataset | undefined, extra: Record<string, unknown> = {}): Dataset {
  const marked = { ...data, metadata: { ...data.metadata, origin_overlay_panel: true, ...(member.figure.layers_joined ? { origin_overlay_joined: member.figure.layers_joined } : {}), ...extra } };
  return originOverlayDataset(existing?.id ?? nextDatasetId(), `${member.stem}:${figureLabel(member)} (overlay)`, marked, member.id, member.id, existing);
}

/** One overlay dataset per cross-book double-Y pair (`pairOverlays`) and per other family member whose curves span >= 2 books (or
 *  >= 2 X blocks), and the family re-pointed at them; null when no member
 *  needs one (the plain per-book panels already cover it). Built only: the
 *  caller commits `datasets` once the layout is known to be trustworthy.
 *  Each overlay is stamped with ITS layer as both source and entry, so a
 *  re-apply refreshes it in place and the Library's open/re-apply guards
 *  (`libraryOpen`, `confirmOriginReapplyDiscard`) see it as that layer's. */
export function layerOverlays(
  family: OriginFigureEntry[],
  siblings: Dataset[],
  datasets: Dataset[],
  saved = false,
): { family: OriginFigureEntry[]; datasets: Dataset[] } | null {
  const pairs = pairOverlays(family, siblings, datasets, saved);
  const staged = [...new Set(pairs.values())];
  let refused = false;
  const mapped = family.map((member) => {
    const pair = pairs.get(member.id);
    if (pair) return { ...member, datasetId: pair.id };
    // F-480: each layer's own plot range, blanked on its own overlay; a range the sheet cannot hold refuses the page
    const win = figureWindow(member.figure, datasets.find((d) => d.id === member.datasetId), false);
    if (win.refusal) refused = true;
    const data = win.refusal ? null : buildOverlayDataset(member.figure, siblings, undefined, !!win.rowRange, undefined, win.rowRange);
    if (!data) return member;
    const held = ownOverlay(member, datasets);
    // a page saved when this layer needed no overlay (F-1663, F-1664, F-1667 came later) was drawn from the book, and still is
    if (saved && !held && needsOwnColumns(siblings, member.figure) && !buildOverlayDataset(withoutOwnColumns(siblings, member.figure), siblings, undefined, !!win.rowRange, undefined, win.rowRange)) return member;
    const ds = panelOverlay(member, data, held);
    staged.push(ds);
    return { ...member, datasetId: ds.id };
  });
  return staged.length && !refused ? { family: mapped, datasets: staged } : null;
}

/** The layers an apply of `entry` works on: its page's, or only the two halves of a split layer (`otherHalf`) when the
 *  page can be drawn neither as one plot (`originApplyRun`'s hosted and multi-axis groups) nor as panels. As a two-layer window they keep every curve, each on its own X and its own Y axis. */
export function applyFamily(
  entry: OriginFigureEntry,
  all: OriginFigureEntry[],
  prepare: (member: OriginFigureEntry) => OriginFigureEntry,
  siblings: Dataset[],
  datasets: Dataset[],
  libs: OriginApplyLibs,
): OriginFigureEntry[] {
  const page = figureLayerFamily(entry, all);
  const half = page.length > 2 ? otherHalf(entry, page) : null;
  if (!half) return page;
  const members = page.map(prepare);
  if (hostedLayerGroup(members)) return page;
  const two = (why: string): OriginFigureEntry[] => {
    toast(why, "info");
    return [entry, half].sort((a, b) => (a.figure.layer ?? 1) - (b.figure.layer ?? 1));
  };
  const multi = multiYLayerGroup(members);
  if (multi && members.every((m) => overlayBooks(m.figure, siblings).length > 0)) {
    // one plot only where `originApplyRun` builds its overlay; where it refuses, each layer opens alone: a split one as its halves
    const win = pairWindow([multi.host, multi.right, ...multi.extras].map((m) => m.figure), datasets.find((d) => d.id === entry.datasetId));
    return win.refusal || entry.figure.bar_categories ? two(win.refusal ?? `${entry.figure.name}: showing this layer only`) : page;
  }
  const staged = layerOverlays(members, siblings, datasets);
  const ids = new Set(staged?.datasets.map((d) => d.id));
  const drawn = staged && libs.resolveSpatialPanels(staged.family, [...datasets.filter((d) => !ids.has(d.id)), ...staged.datasets]);
  // a composition keeps the page only with both halves in ONE panel: on two they are opaque and one hides the other
  const together = (of: typeof drawn): boolean => !!of?.panels.some((p) => p.sourceFigureIds?.includes(entry.id) && p.sourceFigureIds.includes(half.id));
  const trusted = !!drawn && drawn.layout !== "ordinal" && !drawn.droppedOverlays; // the run then composes the staged overlays
  if (trusted && together(drawn)) return page;
  const oneX = new Set([entry, half].flatMap((e) => (e.figure.curves ?? []).map((c) => `${c.book}|${c.x}`))).size === 1;
  const ranged = page.some((m) => m.figure.row_range);
  const plain = libs.resolveSpatialPanels(members, datasets);
  // plain panels read the book: a half that draws through an overlay (a masked cell, row-number X, a filter) is not drawn right on them
  const overlaid = !!staged?.family.some((m, i) => (m.id === entry.id || m.id === half.id) && m.datasetId !== members[i].datasetId);
  if (!trusted && !overlaid && oneX && !ranged && plain && together(plain)) return page;
  // the reason told is the one that holds: a layer without data, a plot range plain panels cannot draw, or no layout to trust
  return two(!plain
    ? "multi-panel layout: not every layer resolved a dataset — showing this layer only"
    : ranged
      ? `${entry.figure.name}: a layer's plot range cannot be drawn on the panels here — showing this layer only`
      : trusted
        ? `${entry.figure.name}: these stacked layers cannot be drawn as one plot here — showing this layer only`
        : "multi-panel layout: the page's layout was not decoded — showing this layer only");
}

/** Apply `family` (>= 2 resolved layers) as spatial panels; false when any
 *  layer does not resolve (the caller falls back). With `staged` overlays the
 *  apply also requires a TRUSTED layout (decoded tiled or page geometry, no
 *  dropped overlay layer): otherwise nothing is committed and the caller's
 *  older single-layer overlay apply runs, as before B1. */
export function applySpatialPanels(
  set: SliceSet,
  get: SliceGet,
  entry: OriginFigureEntry & { datasetId: string },
  id: string,
  figName: string,
  family: OriginFigureEntry[],
  libs: OriginApplyLibs,
  staged: Dataset[] = [],
): boolean {
  if (isMapLayer(entry.figure)) return false; // its own row in the Library opens the map (F-1665)
  const stagedIds = new Set(staged.map((d) => d.id));
  const pool = [...get().datasets.filter((d) => !stagedIds.has(d.id)), ...staged];
  const spatialResult = libs.resolveSpatialPanels(family, pool);
  if (!spatialResult) return false;
  const { panels: placedAll, layout, droppedOverlays, dropped } = spatialResult;
  const page = pageHere(get(), entry) === "same" ? pageLayers(entry, get().originFigures) : null; // before the stage changes
  // a legend Origin places outside its frame, under a layer that stands over that frame, is left out (lib/originLegendCovered)
  const covered = coveredLegendPanels(placedAll, new Map(family.map((e) => [e.id, e.figure] as const)));
  const placed = covered.size ? placedAll.map((p, i) => (covered.has(i) ? { ...p, showLegend: false } : p)) : placedAll;
  if (staged.length && (layout === "ordinal" || droppedOverlays > 0)) return false;
  if (staged.length) {
    set((s) => {
      const known = new Set(s.datasets.map((d) => d.id));
      return {
        datasets: [
          ...s.datasets.map((d) => staged.find((x) => x.id === d.id) ?? d),
          ...staged.filter((d) => !known.has(d.id)),
        ],
      };
    });
  }
  startOriginView(set, get, entry.datasetId, page, entry);
  const composition = spatialComposition(placed);
  // showAxisBox is the SINGLETON flag `useMultiPanelStage` reads for
  // every spatial panel (item 4) — Origin layers are boxed by default.
  set({
    stackMode: true,
    composition,
    // #54: a fresh tiled apply starts at the app-wide default fit
    // (Preferences ▸ Plot ▸ Multi-panel fit). The per-window value then
    // persists in `.dwk`.
    // A trusted overlapping/inset composition must begin in page mode;
    // the grid-oriented default would otherwise flatten its geometry.
    panelFit: layout === "page" ? "page" : get().defaultPanelFit,
    // #54 Stage 2: prefill the window's page from the figure's decoded
    // page size — aspect-honest (Origin page units aren't physical), null
    // when the page didn't decode. Enables the "page" fit + page export.
    pageSetup: pageSetupFromDecoded(family[0].figure.page ?? null),
    ...ORIGIN_FIGURE_AXIS,
    ...forwardDirection(originDividePatch(get(), {}, topAxisPatch(get().xFmt).xFmt)), // panels carry their own factors and directions
    hiddenChannels: [],
    // Spatial bands live on each SpatialPanel; clear only the singleton
    // overlay list so a prior single plot cannot leak into this view.
    regionShades: [],
    // the page's own notes, shapes and lines are on its panels: one an earlier single-layer apply left on the plot goes
    annotations: keepOwnObjects(get().annotations, FIGURE_NOTE_PREFIX, []),
    shapes: keepOwnObjects(get().shapes, FIGURE_MARK_PREFIX, []),
    ...refLinePatch(get().refLines, [], true),
  });
  // The window keeps this page when another window takes focus, and is found again by its figure (lib/windowArrangement.ts).
  set((s) => s.focusedWindowId === null || composition?.kind !== "spatial" ? {} : {
    windowArrangements: {
      ...s.windowArrangements,
      [s.focusedWindowId]: { datasetId: s.activeId, composition, figureId: family[0].id },
    },
  });
  showPage(set, get, family[0].id);
  get().recordMacro(`Apply figure ${lit(figName)}`, `qz.applyFigure(${lit(id)})`);
  for (const msg of libs.spatialApplyNotices(layout, placed.length, tooManyAxesNotice(figName, dropped))) toast(msg, "info");
  // a statistics panel draws its own axes: a line across its plot is missing there (one on the frame's edge is not)
  const across = new Set(family.filter((e) => e.figure.ref_lines?.some((ln) => !ln.edge)).map((e) => e.id));
  const statLines = placed.filter((p) => p.stat && p.sourceFigureIds?.some((fid) => across.has(fid))).length;
  if (statLines) toast(`${figName}: the reference lines of ${statLines === 1 ? "a statistics panel" : `${statLines} statistics panels`} are not drawn`, "info");
  const cut = refLinesLeftOut(figName, family.map((e) => e.figure), family.filter((e) => !e.figure.off_page).map((e) => e.figure));
  if (cut) toast(cut, "info");
  const under = layout === "page" ? coveredLayerNotice(placed, family) : null;
  if (under) toast(under, "info");
  return true;
}
