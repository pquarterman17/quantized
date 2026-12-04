// THE RECALC ENGINE (#1; K3/K5c/K5d generalize it over derived worksheets),
// extracted from store/useApp.ts (audit P4.1, the ninth domain — store-size
// ratchet, MAIN_PLAN #2). Composed into the ONE useApp store exactly like
// ./datasetSelection: `useApp` spreads `createRecalcEngineSlice(set, get)`
// into the store, so every `useApp((s) => s.staleFits)` selector and
// `getState().touchDataset(id)` call keeps working. A code boundary, not a
// second store.
//
// WHAT THIS MODULE OWNS: the `recalcMode`/`staleDatasets`/`staleFits` fields
// (declared and initialized HERE, an own-state slice), the scheduler's
// module-level state (debounce timer, in-progress guard, pending follow-up
// flag), and the four actions — `setRecalcMode`, `touchDataset`, `recalcNow`,
// `setFitSpec`. The work a pass does stays where it was: ./recalcDatasets
// (corrections + derived worksheets) and ./recalcFits (saved fits), both
// loaded lazily by the pass.
//
// Contract: none of the four records an undo step or a macro step, and none
// toasts — except `recalcNow` when its lazy pass module fails to load, which
// must not pass silently. `touchDataset` only ever ADDS ids to the stale lists, never mutates
// data. The scheduler state is per MODULE, not per call, on purpose: the
// guard is what stops a pass's own writes from re-marking (the loop would
// feed itself), and the pending flag is what turns a mid-pass `recalcNow`
// into a follow-up pass instead of a no-op (#3).
//
// WHAT IT MUST NOT IMPORT: nothing from `../components`, no React. ./useApp
// is TYPE-only, so the runtime graph stays one-directional (useApp -> here).
//
// Characterization tests: store/recalcEngine.characterization.test.ts (the
// exact keys each action writes, the debounce, the re-entrancy contract) —
// written green against the pre-extraction useApp.ts and unchanged by the
// move. store/recalc.test.ts covers what a pass recomputes.

import { committedOutputsOf } from "../lib/committedOutputGraph";
import { downstreamOf, markStale, type RecalcMode } from "../lib/recalc";
import type { FitSpec } from "../lib/types";
import { FIT_ROW_IDENTITIES } from "../lib/rowSidecars";
import { refreshFitRefsLater } from "./computedColumns";
import { drainUserTouches, queueUserTouch } from "./recalcPassState";
import { failWithRetry } from "./toasts";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

// Recalc scheduler internals (#1): a module-level debounce timer plus an
// in-progress guard so the recalc's own applyCorrections calls never re-mark
// or re-schedule (the loop would otherwise feed itself).
let _recalcTimer: ReturnType<typeof setTimeout> | null = null;
let _recalcInProgress = false;
let _recalcPending: false | { auto: boolean } = false; // #3: request mid-pass -> follow-up pass, not a no-op
let _recalcEverything = false; // audit #22: the next pass marks everything first

export interface RecalcEngineSlice {
  // Recalc engine (#1): auto re-runs downstream corrections/fits when data
  // changes; manual only flips staleness (#4 badges); off does neither.
  recalcMode: RecalcMode;
  // Dirty nodes awaiting recalculation (dataset ids). A dataset is stale when
  // its corrections need re-deriving (its bg source changed); a fit is stale
  // when its dataset's data changed under a saved fitSpec.
  staleDatasets: string[];
  staleFits: string[];
  // Mark everything downstream of a data change, run the dirty set now, and
  // record/clear a dataset's re-runnable fit spec.
  setRecalcMode: (mode: RecalcMode) => void;
  touchDataset: (id: string) => void;
  // `everything` (worksheet audit #22): mark EVERY derived node stale first —
  // how "Recalculate now" works in "off" mode, which tracks no staleness.
  recalcNow: (options?: { everything?: boolean; auto?: boolean }) => Promise<void>;
  setFitSpec: (id: string, spec: FitSpec | null, rowIdentities?: Record<string, string>) => void;
}

export function createRecalcEngineSlice(set: SliceSet, get: SliceGet): RecalcEngineSlice {
  return {
    recalcMode: "auto",
    staleDatasets: [],
    staleFits: [],
    // `downstreamOf` (lib/recalc.ts) walks the WIDENED ds/col/sheet/fit
    // graph, so a dataset with `derivedFrom` set (K2, L0.50) lands in
    // `down.datasets`/`down.fits` exactly like a bgRef-chained one — no
    // separate sheet-marking path. That satisfies K5c's "no automatic
    // recompute on source edit beyond stale-marking": `touchDataset` only
    // ever ADDS ids, whether the auto-mode debounce fires or not.
    // `recalcNow` is the async stale-marked scheduler path a sheet
    // recalculates through; its two-phase order (datasets, then
    // `recomputeStaleFits`) processes a ds→sheet→fit chain in the right
    // order inside one pass, because `down.fits` came from the SAME walk.
    setRecalcMode: (recalcMode) => set({ recalcMode }),
    touchDataset: (id) => {
      const s = get();
      if (s.recalcMode === "off") return;
      const down = downstreamOf(s.datasets, id);
      // Lane RL: a committed analysis output (lib/committedOutputGraph.ts) of
      // the touched dataset, or of anything it re-derives, is stale too.
      const committed = committedOutputsOf(s.analysisResults, [id, ...down.datasets]);
      if (_recalcInProgress) {
        // The recalc's own writes never re-mark what a pass recomputes. A
        // committed output is never recomputed by a pass (it stays stale), so
        // marking it cannot feed the loop, and an edit made DURING a pass (an
        // exclusion, say) must not leave it reading Current (lane IR).
        const marked = markStale(s.staleDatasets, committed);
        if (marked !== s.staleDatasets) set({ staleDatasets: marked });
        // Lane RP: anything the pass is not itself writing is a USER edit; it
        // is replayed once the pass settles (./recalcPassState).
        queueUserTouch(id);
        return;
      }
      const staleDatasets = markStale(s.staleDatasets, [...down.datasets, ...committed]);
      // A fit set to Never (lib/fitRecalcMode.ts) is never marked out of date; one set to Automatic refits even when the project is not.
      const mode = (fid: string) => s.datasets.find((d) => d.id === fid)?.fitSpec?.recalc ?? s.recalcMode; // lib/fitRecalcMode.ts
      const fits = down.fits.filter((fid) => mode(fid) !== "off");
      const staleFits = markStale(s.staleFits, fits);
      if (staleDatasets !== s.staleDatasets || staleFits !== s.staleFits) {
        set({ staleDatasets, staleFits });
      }
      if ((s.recalcMode === "auto" || fits.some((fid) => mode(fid) === "auto")) && (staleDatasets.length || staleFits.length)) {
        // Debounced: a burst of cell edits triggers ONE downstream pass.
        if (_recalcTimer) clearTimeout(_recalcTimer);
        _recalcTimer = setTimeout(() => {
          _recalcTimer = null;
          void get().recalcNow({ auto: true });
        }, 400);
      }
    },
    recalcNow: async (options) => {
      // Worksheet audit #22: "off" (Origin's "None") never marks anything
      // stale, so a plain pass had nothing to run and "Recalculate now" did
      // nothing. An explicit everything-pass marks every node downstream of
      // every dataset first, so the manual request still recalculates.
      if (options?.everything) _recalcEverything = true; // done by the pass, below
      // #3: a request that arrives mid-pass (refreshFitRefsFor's own call,
      // reached from inside recomputeStaleFits below) sets the pending flag
      // for a follow-up pass below, rather than the silent no-op it used to be.
      if (_recalcInProgress) return void (_recalcPending = { auto: options?.auto === true && (!_recalcPending || _recalcPending.auto) }); // asked once = asked
      _recalcInProgress = true;
      try {
        // The pass itself is a lazy chunk (bundle budget): it only ever runs
        // asynchronously, after an edit's debounce or on request, so nothing
        // on first paint needs it. The in-progress flag is set BEFORE this
        // await, so the re-entrancy contract above is unchanged.
        const pass = await Promise.all([import("./recalcDatasets"), import("./recalcFits")]).catch(() => null);
        if (!pass) {
          // The chunk would not download: nothing ran, everything that was
          // stale still is. Say so, offer the same request again, and drop
          // the everything-latch (Retry re-states it) so a LATER ordinary
          // pass does not inherit a recalculate-everything nobody asked for.
          const everything = _recalcEverything;
          _recalcEverything = false;
          const msg = "Recalculation didn't start: its module failed to load — stale results are unchanged";
          return failWithRetry(get().setStatus, msg, () => void get().recalcNow({ everything }));
        }
        const [{ markEverythingStale, recomputeStaleDatasets }, { recomputeStaleFits }] = pass;
        if (_recalcEverything) {
          _recalcEverything = false;
          markEverythingStale(set, get);
        }
        if (!options?.auto || get().recalcMode === "auto") await recomputeStaleDatasets(set, get); // an automatic pass for one fit leaves the sheets to the project mode
        await recomputeStaleFits(set, get, options?.auto === true);
      } finally {
        _recalcInProgress = false;
        // Lane RP: user edits made mid-pass, applied now under the current mode.
        for (const id of drainUserTouches()) {
          try { get().touchDataset(id); } catch { /* a dataset deleted mid-pass: nothing to mark */ }
        }
        const again = _recalcPending;
        _recalcPending = false;
        if (again) void get().recalcNow(again);
      }
    },
    setFitSpec: (id, spec, rowIdentities) => {
      set((s) => ({ datasets: s.datasets.map((d) => {
        if (d.id !== id) return d;
        if (!spec) return { ...d, fitSpec: undefined };
        const raw = d.raw && d.raw.time.length === d.data.time.length && rowIdentities
          ? { ...d.raw, metadata: { ...d.raw.metadata, [FIT_ROW_IDENTITIES]: rowIdentities } }
          : d.raw;
        return {
          ...d,
          data: rowIdentities
            ? { ...d.data, metadata: { ...d.data.metadata, [FIT_ROW_IDENTITIES]: rowIdentities } }
            : d.data,
          ...(raw !== d.raw ? { raw } : {}),
          fitSpec: { ...spec, recalc: spec.recalc ?? d.fitSpec?.recalc }, // a re-fit keeps the fit's own mode
        };
      }) }));
      refreshFitRefsLater(id, get); // P2.5: fit() columns follow the fit
    },
  };
}
