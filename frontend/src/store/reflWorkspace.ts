// Reflectometry workspace model store (day-0 contract, lane R1). A standalone
// store, like store/multivar.ts: it couples to nothing in useApp. The draft model
// is NOT persisted (owner default 2026-12-21); fits persist as ReflFitRecords.
//
// Every action is structurally shared: an action that changes nothing returns
// the same state, and a change replaces only the path it touches, so a selector
// that returns a stored reference never re-renders for an unrelated edit.
// Selectors must return stored references, never fresh objects.

import { create } from "zustand";
import type { LayerField, Radiation, SampleId, WsConstraint, WsData, WsModel, WsParam } from "../lib/reflWsModel";
import {
  appendSample,
  clearSampleOverride,
  deleteLayer,
  dropSample,
  insertLayer,
  patchLayerParam,
  renameLayer,
  reorderLayer,
} from "../lib/reflWsLayerOps";
import { isDomain, syncDomain } from "../lib/reflWsDomain";

export const MAX_SAMPLES = 8;

interface ReflWorkspaceState {
  model: WsModel | null;
  selectedLayerId: string | null;
  selectedSample: SampleId;
  setModel: (model: WsModel | null) => void;
  /** Patch one parameter of a layer. `sample` absent or "S1" edits the primary
   *  row; another sample edits (and creates) its override of that field. */
  updateLayerParam: (layerId: string, field: LayerField, patch: Partial<WsParam>, sample?: SampleId) => void;
  /** Insert a new film row after `afterId` (never after the substrate). */
  addLayer: (afterId: string) => void;
  /** Remove a film row (the ambient and substrate cannot be removed). */
  removeLayer: (id: string) => void;
  /** Move a film row to index `toIndex` (clamped between ambient and substrate). */
  moveLayer: (id: string, toIndex: number) => void;
  addSample: () => void;
  removeSample: (id: SampleId) => void;
  /** Add, or replace by `id`, a constraint. */
  setConstraint: (constraint: WsConstraint) => void;
  removeConstraint: (id: string) => void;
  /** Make a sample's cell follow the primary again. */
  clearOverride: (layerId: string, field: LayerField, sample: SampleId) => void;
  renameLayer: (id: string, name: string) => void;
  setGlobal: (field: "scale" | "background", patch: Partial<WsParam>) => void;
  setRadiation: (radiation: Radiation) => void;
  /** Replace the bound data sets (each names the sample it is fitted against). */
  setData: (data: WsData[]) => void;
  selectLayer: (id: string | null) => void;
  selectSample: (id: SampleId) => void;
}

/** A second stack that is a magnetic domain of the first is derived from it (lib/reflWsDomain.ts) INSIDE the write, whichever
 *  path the write takes (an action, a loaded record, fitted values written back): the copy can never disagree with the first
 *  stack, and every subscriber (Undo among them) sees one change, from the state before the edit to the derived one. */
export const useReflWorkspace = create<ReflWorkspaceState>((raw, get, api) => {
  const set: typeof raw = (partial) =>
    raw((state) => {
      const part = typeof partial === "function" ? partial(state) : partial;
      const model = part.model;
      return model && model !== state.model && isDomain(model) ? { ...part, model: syncDomain(model) } : part;
    });
  api.setState = set;

  /** Apply `edit` to the model; `edit` returns the same model for a no-op. */
  const change = (edit: (m: WsModel) => WsModel | null, extra?: (next: WsModel) => Partial<ReflWorkspaceState>): void => {
    const { model } = get();
    if (!model) return;
    const next = edit(model);
    if (!next || next === model) return;
    set({ model: next, ...(extra ? extra(next) : {}) });
  };

  return {
    model: null,
    selectedLayerId: null,
    selectedSample: "S1",

    setModel: (model) => {
      if (model === get().model) return;
      set({ model, selectedLayerId: null, selectedSample: "S1" });
    },

    updateLayerParam: (layerId, field, patch, sample = "S1") => change((m) => patchLayerParam(m, layerId, field, patch, sample)),

    clearOverride: (layerId, field, sample) => change((m) => clearSampleOverride(m, layerId, field, sample)),

    renameLayer: (id, name) => change((m) => renameLayer(m, id, name)),

    setGlobal: (field, patch) =>
      change((m) => {
        const cur = m.globals[field];
        const next = { ...cur, ...patch };
        if (next.value === cur.value && next.vary === cur.vary && next.min === cur.min && next.max === cur.max) return m;
        // An edit makes the scale the user's: the file's intensity no longer re-seeds it.
        const { scaleSource: _gone, ...rest } = m.globals;
        return { ...m, globals: field === "scale" ? { ...rest, scale: next } : { ...m.globals, [field]: next } };
      }),

    setRadiation: (radiation) => change((m) => (m.radiation === radiation ? m : { ...m, radiation })),

    setData: (data) => change((m) => (data === m.data ? m : { ...m, data })),

    addLayer: (afterId) => {
      let added: string | null = null;
      change((m) => {
        const r = insertLayer(m, afterId);
        added = r?.id ?? null;
        return r?.model ?? m;
      });
      if (added) set({ selectedLayerId: added });
    },

    removeLayer: (id) =>
      change(
        (m) => deleteLayer(m, id),
        () => (get().selectedLayerId === id ? { selectedLayerId: null } : {}),
      ),

    moveLayer: (id, toIndex) => change((m) => reorderLayer(m, id, toIndex)),

    addSample: () => {
      let added: SampleId | null = null;
      change((m) => {
        const r = appendSample(m);
        added = r?.id ?? null;
        return r?.model ?? m;
      });
      if (added) set({ selectedSample: added });
    },

    removeSample: (id) =>
      change(
        (m) => dropSample(m, id),
        () => (get().selectedSample === id ? { selectedSample: "S1" as SampleId } : {}),
      ),

    setConstraint: (constraint) =>
      change((m) => {
        const at = m.constraints.findIndex((c) => c.id === constraint.id);
        if (at < 0) return { ...m, constraints: [...m.constraints, constraint] };
        const old = m.constraints[at];
        if (old.target === constraint.target && old.expr === constraint.expr) return m;
        return { ...m, constraints: m.constraints.map((c, i) => (i === at ? constraint : c)) };
      }),

    removeConstraint: (id) =>
      change((m) =>
        m.constraints.some((c) => c.id === id) ? { ...m, constraints: m.constraints.filter((c) => c.id !== id) } : m,
      ),

    selectLayer: (id) => {
      if (get().selectedLayerId !== id) set({ selectedLayerId: id });
    },

    selectSample: (id) => {
      if (get().selectedSample !== id) set({ selectedSample: id });
    },
  };
});
