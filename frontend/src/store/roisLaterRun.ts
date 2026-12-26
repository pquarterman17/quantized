// Actions of `./rois` that only lazy chunks call, moved verbatim (bundle diet slice 46).
// store/moreActionsLazy.ts is their eager proxy; callers import store/moreActionsReady.
import type { RoiDef } from "../lib/roi";
import { SLOT, working } from "./rois";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

let _roiSeq = 0;
const nextRoiId = (): string => `roi-${Date.now().toString(36)}-${++_roiSeq}`;

export type RoisLaterRun = Pick<AppState, "saveRoi" | "applySavedRoi" | "removeSavedRoi">;

export function createRoisLaterRun(set: SliceSet, get: SliceGet): RoisLaterRun {
  return {
    saveRoi: (name) => {
      const s = get();
      const nm = name.trim() || "Untitled ROI";
      // A plain-map shape ("map" space) is saved with the two channel names it was drawn on (roisCodec.ts).
      const kind = s.mapRoi ? "rect" : s.mapRuler ? "ruler" : s.mapPolygon ? "polygon" : null;
      if (!kind) return null;
      const def = { id: nextRoiId(), name: nm, kind, [kind]: s[SLOT[kind]] } as RoiDef;
      get().recordHistory("save ROI");
      set((st) => ({ savedRois: [...st.savedRois, def] }));
      return def.id;
    },
    applySavedRoi: (id) => {
      const def = get().savedRois.find((r) => r.id === id);
      if (!def) return;
      const kind = def.kind as keyof typeof SLOT;
      if (SLOT[kind]) set(working(SLOT[kind], (def as Record<string, unknown>)[kind]));
      // kind:"sector" — see the field's own doc above; item 8 reads
      // savedRois directly for its sector card, no working-slot hand-off.
    },
    removeSavedRoi: (id) => {
      if (!get().savedRois.some((r) => r.id === id)) return;
      get().recordHistory("remove saved ROI");
      set((st) => ({ savedRois: st.savedRois.filter((r) => r.id !== id) }));
    },
  };
}
