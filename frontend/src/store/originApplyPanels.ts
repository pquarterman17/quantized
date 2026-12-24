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
import { figureLabel, type OriginFigureEntry } from "../lib/originFigures";
import { buildOverlayDataset, originOverlayDataset, overlayY2Columns, topAxisPatch } from "../lib/originOverlayFigure";
import { originDividePatch } from "../lib/originTickDivide";
import { coveredLayerNotice, crossBookPairs } from "../lib/originPanelPairs";
import { FIGURE_REF_PREFIX } from "../lib/originRefLines";
import { pageSetupFromDecoded } from "../lib/pageGeometry";
import type { Dataset, DataStruct } from "../lib/types";
import { lit } from "../lib/macro";
import { duplicatedArrangements, focusOpenPage, handoffArrangements, windowShowingPage } from "../lib/windowArrangement";
import { nextDatasetId } from "./idSeq";
import { figureWindow, pairWindow } from "./originApplyWindow";
import type { OriginApplyLibs } from "./originApplyLibs";
import { forwardDirection } from "../lib/originAxisDirection";
import { ORIGIN_FIGURE_AXIS, ORIGIN_FIGURE_MODE_RESET, ORIGIN_FIGURE_Y2_RESET } from "./originApplyState";
import { toast } from "./toasts";
import { recordPageShown } from "../lib/originSamePage";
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
  for (const [low, up] of crossBookPairs(family)) {
    const existing = ownOverlay(low, datasets);
    // a reopened page takes the overlay the project holds as it is: a source book may be gone since
    if (saved) {
      if (existing?.data.metadata?.origin_overlay_right === up.id) out.set(low.id, existing).set(up.id, existing);
      continue;
    }
    const win = pairWindow([low.figure, up.figure], datasets.find((d) => d.id === low.datasetId));
    const data = win.refusal ? null : buildOverlayDataset(low.figure, siblings, up.figure, false, undefined, win.rowRange);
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
 *  discard check, `confirmOriginReapplyDiscard`, asks for it). */
function panelOverlay(member: OriginFigureEntry, data: DataStruct, existing: Dataset | undefined, extra: Record<string, unknown> = {}): Dataset {
  const marked = { ...data, metadata: { ...data.metadata, origin_overlay_panel: true, ...extra } };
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
    const ds = panelOverlay(member, data, ownOverlay(member, datasets));
    staged.push(ds);
    return { ...member, datasetId: ds.id };
  });
  return staged.length && !refused ? { family: mapped, datasets: staged } : null;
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
  const stagedIds = new Set(staged.map((d) => d.id));
  const pool = [...get().datasets.filter((d) => !stagedIds.has(d.id)), ...staged];
  const spatialResult = libs.resolveSpatialPanels(family, pool);
  if (!spatialResult) return false;
  const { panels: placedAll, layout, droppedOverlays } = spatialResult;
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
  get().setActive(entry.datasetId);
  const composition = spatialComposition(placed);
  // showAxisBox is the SINGLETON flag `useMultiPanelStage` reads for
  // every spatial panel (item 4) — Origin layers are boxed by default.
  set({
    ...ORIGIN_FIGURE_MODE_RESET,
    ...ORIGIN_FIGURE_Y2_RESET,
    stackMode: true,
    showLegend: true, // each panel's own switch decides; a stale hide from the figure applied before does not carry over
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
    refLines: get().refLines.filter((r) => !r.id.startsWith(FIGURE_REF_PREFIX)), // an earlier page's own lines go; each panel holds its layer's
  });
  // The window keeps this page when another window takes focus, and is found again by its figure (lib/windowArrangement.ts).
  set((s) => s.focusedWindowId === null || composition?.kind !== "spatial" ? {} : {
    windowArrangements: {
      ...s.windowArrangements,
      [s.focusedWindowId]: { datasetId: s.activeId, composition, figureId: family[0].id },
    },
  });
  recordPageShown(get().focusedWindowId, family[0].id, get().activeId);
  get().recordMacro(`Apply figure ${lit(figName)}`, `qz.applyFigure(${lit(id)})`);
  for (const msg of libs.spatialApplyNotices(layout, placed.length, droppedOverlays)) toast(msg, "info");
  // a statistics panel draws its own axes: a line across its plot is missing there (one on the frame's edge is not)
  const across = new Set(family.filter((e) => e.figure.ref_lines?.some((ln) => !ln.edge)).map((e) => e.id));
  const statLines = placed.filter((p) => p.stat && p.sourceFigureIds?.some((fid) => across.has(fid))).length;
  if (statLines) toast(`${figName}: the reference lines of ${statLines === 1 ? "a statistics panel" : `${statLines} statistics panels`} are not drawn`, "info");
  const under = layout === "page" ? coveredLayerNotice(placed, family) : null;
  if (under) toast(under, "info");
  return true;
}
