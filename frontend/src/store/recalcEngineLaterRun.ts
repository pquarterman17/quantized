// Actions of `./recalcEngine` that only lazy chunks call, moved verbatim (bundle diet slice 46).
// store/moreActionsLazy.ts is their eager proxy; callers import store/moreActionsReady.
import { FIT_ROW_IDENTITIES } from "../lib/rowSidecars";
import { refreshFitRefsLater } from "./computedColumns";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type RecalcEngineLaterRun = Pick<AppState, "setFitSpec">;

export function createRecalcEngineLaterRun(set: SliceSet, get: SliceGet): RecalcEngineLaterRun {
  return {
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
