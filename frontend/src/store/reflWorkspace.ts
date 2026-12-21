// Reflectometry workspace model store (day-0 contract, lane R1). A standalone
// store, like store/multivar.ts: it couples to nothing in useApp. The draft model
// is NOT persisted (owner default 2026-12-21); fits persist as ReflFitRecords.
//
// Every action is structurally shared: an action that changes nothing returns
// the same state, and a change replaces only the path it touches, so a selector
// that returns a stored reference never re-renders for an unrelated edit.
// Selectors must return stored references, never fresh objects.

import { create } from "zustand";
import type {
  LayerField,
  SampleId,
  WsConstraint,
  WsLayer,
  WsModel,
  WsParam,
} from "../lib/reflWsModel";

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
  selectLayer: (id: string | null) => void;
  selectSample: (id: SampleId) => void;
}

const same = (a: WsParam, b: WsParam): boolean =>
  a.value === b.value && a.vary === b.vary && a.min === b.min && a.max === b.max;

function nextLayerId(layers: WsLayer[]): string {
  let n = layers.length;
  const used = new Set(layers.map((l) => l.id));
  while (used.has(`layer-${n}`)) n++;
  return `layer-${n}`;
}

function nextSampleId(ids: SampleId[]): SampleId | null {
  for (let k = 2; k <= MAX_SAMPLES; k++) {
    const id = `S${k}` as SampleId;
    if (!ids.includes(id)) return id;
  }
  return null;
}

export const useReflWorkspace = create<ReflWorkspaceState>((set, get) => {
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

    updateLayerParam: (layerId, field, patch, sample = "S1") =>
      change((m) => {
        const at = m.layers.findIndex((l) => l.id === layerId);
        if (at < 0) return m;
        const layer = m.layers[at];
        const current = sample === "S1" ? layer[field] : (layer.perSample[sample]?.[field] ?? layer[field]);
        const merged: WsParam = { ...current, ...patch };
        if (same(current, merged) && (sample === "S1" || layer.perSample[sample]?.[field])) return m;
        const updated: WsLayer =
          sample === "S1"
            ? { ...layer, [field]: merged }
            : { ...layer, perSample: { ...layer.perSample, [sample]: { ...layer.perSample[sample], [field]: merged } } };
        return { ...m, layers: m.layers.map((l, i) => (i === at ? updated : l)) };
      }),

    addLayer: (afterId) =>
      change(
        (m) => {
          const at = m.layers.findIndex((l) => l.id === afterId);
          if (at < 0) return m;
          const index = Math.min(at + 1, m.layers.length - 1); // never after the substrate
          const template = m.layers[Math.max(1, Math.min(at, m.layers.length - 2))];
          const fresh: WsLayer = {
            ...template,
            id: nextLayerId(m.layers),
            name: "New layer",
            perSample: {},
            graded: undefined,
          };
          const layers = [...m.layers.slice(0, index), fresh, ...m.layers.slice(index)];
          return { ...m, layers };
        },
        (next) => ({ selectedLayerId: next.layers.find((l) => !get().model?.layers.some((o) => o.id === l.id))?.id ?? null }),
      ),

    removeLayer: (id) =>
      change(
        (m) => {
          const at = m.layers.findIndex((l) => l.id === id);
          if (at <= 0 || at >= m.layers.length - 1) return m;
          return { ...m, layers: m.layers.filter((_, i) => i !== at) };
        },
        () => (get().selectedLayerId === id ? { selectedLayerId: null } : {}),
      ),

    moveLayer: (id, toIndex) =>
      change((m) => {
        const from = m.layers.findIndex((l) => l.id === id);
        if (from <= 0 || from >= m.layers.length - 1) return m;
        const to = Math.max(1, Math.min(m.layers.length - 2, Math.trunc(toIndex)));
        if (to === from) return m;
        const layers = [...m.layers];
        const [row] = layers.splice(from, 1);
        layers.splice(to, 0, row);
        return { ...m, layers };
      }),

    addSample: () =>
      change(
        (m) => {
          const id = nextSampleId(m.samples.map((s) => s.id));
          if (!id) return m;
          return { ...m, samples: [...m.samples, { id, label: `Sample ${id.slice(1)}` }] };
        },
        (next) => ({ selectedSample: next.samples[next.samples.length - 1].id }),
      ),

    removeSample: (id) =>
      change(
        (m) => {
          if (id === "S1" || !m.samples.some((s) => s.id === id)) return m;
          const strip = (l: WsLayer): WsLayer => {
            if (!(id in l.perSample)) return l;
            const { [id]: _gone, ...rest } = l.perSample;
            return { ...l, perSample: rest };
          };
          return {
            ...m,
            samples: m.samples.filter((s) => s.id !== id),
            layers: m.layers.map(strip),
            data: m.data.map((d) => (d.sample === id ? { ...d, sample: "S1" as SampleId } : d)),
            constraints: m.constraints.filter((c) => !c.target.startsWith(`${id}.`)),
          };
        },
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
