// The BULK VIEW APPLIERS, extracted from store/useApp.ts (audit P4.1 —
// "decompose high-risk frontend god-modules, characterization tests first";
// store-size ratchet, MAIN_PLAN #2). Composed into the ONE useApp store
// instance exactly like ./plotViewSettings and ./reportsFigureDocs — read
// store/windows.ts's header first: `useApp` spreads
// `createViewAppliersSlice(set, get)` into the store, so every existing
// `useApp((s) => ...)` selector and `useApp.getState().facetByColumn(...)`
// call keeps working. This file is a code boundary, not a second store.
//
// WHAT THIS MODULE OWNS: the three actions that install a WHOLE plot view in
// one gesture from a source description, rather than editing one setting at a
// time — `applyOriginFigure` (an imported Origin graph window, in its four
// branches: cross-book overlay, double-Y layer pair, spatial multi-panel
// family, and the single-layer fallback), `facetByColumn` (a small-multiples
// partition by a category column) and `breakAtGaps` (a paneled x-break
// arrangement). store/plotViewSettings.ts's header already named all three
// together as the bulk-appliers it deliberately does NOT own; this is where
// they went. Slice 18 (`plans/BUNDLE_HEADROOM.md`) moved the Origin apply's
// BODY, everything past its preflights, to store/originApplyRun.ts, which
// arrives with the lazy apply libraries; the action here keeps the
// preflights and runs that body synchronously once it has loaded.
//
// WHAT IT DOES NOT OWN, deliberately:
//   - the FIELDS themselves. They stay declared (and initialized) on
//     `AppState` in store/useApp.ts, for the same reason plotViewSettings.ts
//     leaves them there: the per-setting writers, the dataset-switch resets
//     (`setActive`/`addDataset`/`duplicateDataset`) and the `.dwk` hydrate
//     (`loadWorkspace`) all write the same fields and are not part of this
//     cluster.
//   - the Origin-apply PREFLIGHTS. `confirmOriginReapplyDiscard` (the #57
//     discard confirm), `deferOriginFigureApply` (lazy source-book
//     resolution) and `deferOriginApplyLibs` (the lazy apply-chunk fetch)
//     stay in store/originFigureApply.ts, which is one of the three
//     grandfathered store modules allowed to import `components/`. Keeping
//     them there is what lets THIS module stay below the component layer.
//   - the decoded-figure interpretation itself: `lib/originFigures`,
//     `lib/originOverlay`, and the lazily-chunked
//     `lib/originFigureSelection` + `lib/originSpatialPanels` (reached only
//     through `originApplyLibs()`) own every byte-level and binding decision.
//     This module sequences them onto the store; it decides nothing about
//     what an Origin file means.
//
// WHAT IT MUST NOT IMPORT: nothing from `../components`, and no React — this
// is store-layer code (architecture.test.ts's "store/ layering guard" enforces
// it; the grandfathered set is three files and only shrinks). Only `lib/`
// pure helpers, sibling store modules, and the `AppState` TYPE from ./useApp
// (type-only, so the runtime import graph stays one-directional:
// useApp -> here).
//
// Characterization tests: store/viewAppliers.characterization.test.ts pins,
// per action AND per branch, the exact set of top-level store keys each call
// changes (a poisoned whole-getState() diff) plus the applied values, the undo
// label and the macro step. They were written and run GREEN against the
// pre-extraction code in useApp.ts, and pass byte-unchanged against this
// module.

import type { OriginFigureEntry } from "../lib/originFigures";
import { moreActions } from "./moreActionsLazy";
import { originApplyLibs } from "./originApplyLibs"; // apply-only half + body: lazy chunk
import { confirmOriginReapplyDiscard, deferOriginApplyLibs, deferOriginFigureApply } from "./originFigureApply";
import { asOneEditStep } from "./undoStep";
import type { AppState } from "./useApp";

const ORIGIN_APPLY_LABEL = "apply Origin figure";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export interface ViewAppliersSlice {
  // Apply a stored figure after resolving lazy source books; unresolved = no-op.
  // `opts.newWindow` (item 9) opens a fresh window (bound to the figure's
  // dataset) and focuses it FIRST, so the rest of the apply logic — already
  // scoped to "the focused window" via `setActive`/the singleton `set()`
  // calls — lands on the new window instead of overwriting whatever was
  // focused before.
  applyOriginFigure: (id: string, opts?: { newWindow?: boolean; discardConfirmed?: boolean }) => void;
  // Facet-by-column (gap #21 residual): partitions `datasetId`'s analysis-view
  // rows into one small-multiples panel per distinct level of `col` (via
  // `lib/facet.facetPayloads`) and sets a facet `composition` for
  // MultiPanelStage to render. Activates `datasetId`, turns on `stackMode`,
  // and REPLACES any prior arrangement (the union makes that structural).
  // No-op (with a toast) when the dataset is missing or the column has no
  // finite levels to facet on.
  facetByColumn: (datasetId: string, col: number) => void;
  // Paneled x-breaks (gap #21 last residual): mirrors `facetByColumn`'s shape
  // but slices `datasetId`'s CURRENT x-column into contiguous segments (via
  // `lib/facet.breakPayloads`) instead of partitioning by a category column.
  // `breaks` is an explicit `[lo,hi]` override list; when omitted (or empty),
  // auto-detects via `lib/facet.suggestBreaks(xs, gapFactor)`. Activates
  // `datasetId`, commits the ranges to the focused document's
  // `plot.axisBreaks.x` (export + save), and replaces any prior `composition`,
  // as ONE "break at gaps" undo step.
  // No-op (with a toast) when the dataset is missing, has no
  // rows in the analysis view, or no qualifying gap/override breaks exist.
  breakAtGaps: (datasetId: string, breaks?: [number, number][], gapFactor?: number) => void;
}

export function createViewAppliersSlice(set: SliceSet, get: SliceGet): ViewAppliersSlice {
  // Slice 39: facet and break only lazy chunks call; their bodies run from store/viewAppliersRun.ts.
  const lz = moreActions(set, get);
  const slice: ViewAppliersSlice = {
    applyOriginFigure: (id, opts) => {
      let entry = get().originFigures.find((f) => f.id === id);
      if (!entry) return;
      if (confirmOriginReapplyDiscard(get, entry, id, opts)) return;
      // Bundle headroom slice 1: `libs` is the apply-only half of the figure
      // library, a LAZY chunk. An explicitly mapped figure also needs its
      // projection helper from that chunk before its target can be validated.
      const libs = originApplyLibs();
      if (!libs) return deferOriginApplyLibs(get, id, opts);
      if (!entry.datasetId) {
        if (entry.sourceOverrides) entry = libs.originFigureWithSourceMappings(entry, get().datasets);
        if (!entry.datasetId) return libs.reportOriginNotOpened(get, entry);
      }
      const sourceIds = libs.originFigureSourceDatasetIds(entry, get().originFigures, get().datasets);
      if (deferOriginFigureApply(get, id, sourceIds, opts)) return;
      // Past every preflight: the body (store/originApplyRun.ts, bundle
      // headroom slice 18) came with `libs`, so it runs now, synchronously.
      libs.runOriginFigureApplyTitled(set, get, ORIGIN_APPLY_LABEL, entry as OriginFigureEntry & { datasetId: string }, id, opts, libs);
    },
    // Facet-by-column (gap #21 residual): see `lib/composition.ts` for why a
    // facet panel is a different shape from a spatial one.
    // Reads the ANALYSIS view (guard #11 — exclusion #50 ∪
    // filter #53) so faceting honors whatever rows are currently in play, the
    // same contract `plotspec.specToRender`'s facet path already follows. The
    // current x/y channel selection carries over ONLY when `datasetId` is
    // already active (it's a per-dataset choice, meaningless applied to a
    // different dataset's column indices); otherwise `facetPayloads` falls
    // back to its own x=time / default-dense-channels choice, same as a fresh
    // `setActive` would.
    facetByColumn: lz.facetByColumn,
    breakAtGaps: lz.breakAtGaps,
  };
  const applyOriginFigure = slice.applyOriginFigure;
  return { ...slice, applyOriginFigure: (id, opts) => asOneEditStep(get, ORIGIN_APPLY_LABEL, () => applyOriginFigure(id, opts)) };
}
