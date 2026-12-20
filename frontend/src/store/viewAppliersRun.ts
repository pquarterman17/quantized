// The bodies of the two plot-layout actions, Facet by column and Break at gaps
// (bundle diet slice 39, `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the
// entry chunk. Their callers are the lazy plot-layout commands and the Graph
// Builder, which reads the layout they leave and so holds back for the bodies
// (store/moreActionsReady.ts via lib/plotSpecFigure.ts). store/moreActionsLazy.ts
// is the eager proxy; store/viewAppliers.ts keeps the interface and the doc comments.
// Slice 41 added Apply Origin figure with its preflights (store/originFigureApply.ts):
// its callers (the Library's open, the saved-preview window, the migration cockpit) fire
// and forget, and the Stage's sign reads the deferred count (store/originApplyDeferred.ts).
import { compositionPanelCount, facetComposition } from "../lib/composition";
import { breakCompositionFromData, facetPayloads } from "../lib/facet";
import { suggestBreaks } from "../lib/suggestBreaks";
import { lit } from "../lib/macro";
import type { OriginFigureEntry } from "../lib/originFigures";
import { markPageApplied } from "../lib/originSamePage";
import { analysisData } from "../lib/rowstate";
import { originApplyLibs } from "./originApplyLibs"; // apply-only half + body: lazy chunk
import { confirmOriginReapplyDiscard, deferOriginApplyLibs, deferOriginFigureApply } from "./originFigureApply";
import { toast } from "./toasts";
import { asOneEditStep } from "./undoStep";
import type { AppState } from "./useApp";
import type { ViewAppliersSlice } from "./viewAppliers";
import { setFocusedXBreaks } from "./windowDocuments";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

const ORIGIN_APPLY_LABEL = "apply Origin figure";

export type ViewAppliersRun = Pick<ViewAppliersSlice, "applyOriginFigure" | "facetByColumn" | "breakAtGaps">;

export function createViewAppliersRun(set: SliceSet, get: SliceGet): ViewAppliersRun {
  const slice: Pick<ViewAppliersSlice, "applyOriginFigure"> = {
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
  };
  const applyOriginFigure = slice.applyOriginFigure;
  return {
    applyOriginFigure: (id, opts) => {
      markPageApplied(undefined); // a page drawn by THIS apply, not an earlier one
      asOneEditStep(get, ORIGIN_APPLY_LABEL, () => applyOriginFigure(id, opts));
      markPageApplied(get().history.at(-1)?.seq); // after the fold: the position a later edit is measured from
    },
    facetByColumn: (datasetId, col) => {
      const ds = get().datasets.find((d) => d.id === datasetId);
      if (!ds) return;
      const data = analysisData(ds);
      if (!data || data.time.length === 0) {
        toast("no rows to facet (all excluded or filtered out)", "danger");
        return;
      }
      const sameActive = get().activeId === datasetId;
      const panels = facetPayloads(
        data,
        col,
        sameActive ? get().xKey : null,
        sameActive ? get().yKeys : null,
        ds.columnProps,
      );
      if (panels.length === 0) {
        toast("that column has no finite levels to facet on", "danger");
        return;
      }
      // F4.4 (review K5): `facetKey` durably commits onto the focused window's
      // document (below) exactly like `setGroupKey` already does for
      // `groupKey` -- it needs the SAME ONE `recordHistory` call `setGroupKey`
      // makes, or Ctrl+Z after faceting silently reverts whatever edit came
      // BEFORE it instead (facetByColumn itself pushed nothing).
      const historyLenBefore = get().history.length;
      get().recordHistory("facet by column");
      get().setActive(datasetId);
      // L3 (review round 3): `setActive` USUALLY pushes no history of its own
      // (a plain "make this active" navigation) -- EXCEPT when the focused
      // window is pinned with no unpinned candidate to retarget to
      // (`retargetPassiveRebind`), where it creates a fresh window instead, and
      // `createWindow` pushes ITS OWN "create window" entry. Since nothing
      // mutates state between our push above and that one, the two entries are
      // near-duplicate snapshots of the SAME pre-gesture state -- Ctrl+Z would
      // pop "create window" (still correctly reverting the whole gesture, but
      // under the wrong label) and leave a same-state phantom entry sitting on
      // the stack, silently consuming a SECOND Ctrl+Z that the user expects to
      // reach whatever edit genuinely came before this one. Mechanism: drop
      // the later (createWindow's) duplicate, keeping our own — one gesture,
      // one entry, correctly labeled, in BOTH the pinned and unpinned paths.
      if (get().history.length > historyLenBefore + 1) {
        set((s) => ({ history: s.history.slice(0, -1) }));
      }
      // F4.4: `facetKey` is the DURABLE half of this gesture -- bindings-owned
      // like `groupKey`, it commits onto the focused window's document via the
      // SAME "focused facade -> document" sync every other PlotView field
      // already uses (`windowsForSave`/`focusWindow`'s outgoing snapshot), so
      // this facet survives save/reopen and stays rebuildable after a focus
      // switch even once `composition` itself (the immediate render cache) is
      // gone -- see `MultiPanelStage.tsx`'s `facetCompositionFromBinding` fallback.
      set({ stackMode: true, composition: facetComposition(panels), facetKey: col });
      get().recordMacro(
        `Facet by ${ds.data.labels[col] ?? `column ${col}`}`,
        `qz.facetByColumn(${lit(datasetId)}, ${col})`,
      );
    },
    // Paneled x-breaks (gap #21 last residual): see the state-field doc comment
    // for the sharing-axis contrast with `facetByColumn`. Reads the ANALYSIS
    // view (guard #11) so a break honors whatever rows are currently in play.
    // The x-column and y-selection carry over ONLY when `datasetId` is already
    // active (same rationale as `facetByColumn`); otherwise falls back to
    // `breakPayloads`' own x=time / default-dense-channels choice.
    breakAtGaps: (datasetId, breaks, gapFactor) => {
      const ds = get().datasets.find((d) => d.id === datasetId);
      if (!ds) return;
      const grey = get().excludedDisplay === "grey"; // grey rows are drawn: they count, as in the panels and the export
      const kept = analysisData(ds);
      const data = grey ? ds.data : kept; // the rows the plot draws
      const build = (ys: number[] | null) => breakCompositionFromData(kept, useBreaks, xKey, ys, grey && ds.data);
      if (!data || data.time.length === 0) {
        toast("no rows to break (all excluded or filtered out)", "danger");
        return;
      }
      const sameActive = get().activeId === datasetId;
      const xKey = sameActive ? get().xKey : null;
      const yKeys = sameActive ? get().yKeys : null;
      const xs = xKey == null ? data.time : data.values.map((row) => row[xKey]);
      const useBreaks = breaks && breaks.length > 0 ? breaks : suggestBreaks(xs, gapFactor);
      if (useBreaks.length === 0) {
        toast("no large x-gaps found to break at", "danger");
        return;
      }
      const composition = build(yKeys);
      if (compositionPanelCount(composition) < 2) {
        toast("not enough data on both sides of a break to panel", "danger");
        return;
      }
      // ONE undo step, like `facetByColumn`: record before the rebind so the
      // entry snapshots the pre-break state, and fold `setActive`'s own
      // possible "create window" push (pinned focused window) into it.
      asOneEditStep(get, "break at gaps", () => {
        get().recordHistory("break at gaps");
        get().setActive(datasetId);
        // F4.4 review L1: clear the durable `facetKey` binding too -- a prior
        // `facetByColumn` on this SAME dataset leaves it set, and `setActive`
        // only resets it on a genuine dataset switch (`datasetViewDefaults`),
        // never when re-targeting the dataset that's already active. Without
        // this, a later focus round-trip resurrects the REPLACED facet grid
        // instead of this break arrangement (`useEffectiveComposition`'s
        // fallback reads facetKey whenever `composition` itself is null again).
        // The gap ranges go into the focused window's document too
        // (`plot.axisBreaks.x`), so the export, a save and a focus switch read
        // the same break the screen shows. `stackMode` is left alone: a break
        // mounts on its own (`multiPanelShowing`), so a collapsed break
        // returns to the user's own layout, not to a stack the export cannot
        // draw.
        // A non-active dataset (macro replay) was measured on its time axis,
        // but activating it may restore another x and channels (technique
        // memory). The view keeps the measured x, and the panels take the
        // activated channels, so screen, view and export describe one plot.
        // (Panel count depends on rows only, so it is still >= 2.)
        const built = sameActive ? composition : (build(get().yKeys) ?? composition);
        set((s) => ({
          composition: built,
          facetKey: null,
          ...(s.xKey === xKey ? {} : { xKey }),
          plotWindows: setFocusedXBreaks(s.plotWindows, s.focusedWindowId, [...useBreaks].sort((a, b) => a[0] - b[0])),
        }));
      });
      get().recordMacro(`Break x-axis at gaps`, `qz.breakAtGaps(${lit(datasetId)})`);
    },
  };
}
