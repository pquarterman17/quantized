// Model pane: the edits the store has no action for yet (layer name, graded
// profile, override removal, sample label). Each goes through `setModel` and
// restores the selection, which `setModel` resets. When the store grows
// matching actions, swap them in here and nothing else changes.

import type { LayerField, SampleId, WsGradedProfile, WsLayer, WsModel } from "./reflWsTypes";
import { useReflWorkspace } from "../../../store/reflWorkspace";

export function apply(edit: (m: WsModel) => WsModel): void {
  const { model, selectedLayerId, selectedSample, setModel, selectLayer, selectSample } = useReflWorkspace.getState();
  if (!model) return;
  const next = edit(model);
  if (next === model) return;
  setModel(next);
  selectLayer(selectedLayerId);
  selectSample(selectedSample);
}

function mapLayer(m: WsModel, id: string, fn: (l: WsLayer) => WsLayer): WsModel {
  const at = m.layers.findIndex((l) => l.id === id);
  if (at < 0) return m;
  const next = fn(m.layers[at]);
  return next === m.layers[at] ? m : { ...m, layers: m.layers.map((l, i) => (i === at ? next : l)) };
}

export function renameLayer(id: string, name: string): void {
  apply((m) => mapLayer(m, id, (l) => (l.name === name ? l : { ...l, name })));
}

/** Set (or, with `undefined`, remove) a film row's graded profile. A graded row
 *  carries no absorption, as in the legacy table. */
export function setGraded(id: string, graded: WsGradedProfile | undefined): void {
  apply((m) =>
    mapLayer(m, id, (l) => {
      if (graded === undefined) return l.graded === undefined ? l : { ...l, graded: undefined };
      return { ...l, graded, isld: l.graded ? l.isld : { ...l.isld, value: 0, vary: false } };
    }),
  );
}

/** Drop a sample's override of one field: the cell reads "same as S1" again. */
export function clearOverride(id: string, sample: SampleId, field: LayerField): void {
  apply((m) =>
    mapLayer(m, id, (l) => {
      const mine = l.perSample[sample];
      if (!mine || mine[field] === undefined) return l;
      const { [field]: _gone, ...rest } = mine;
      const { [sample]: _own, ...others } = l.perSample;
      return { ...l, perSample: Object.keys(rest).length ? { ...others, [sample]: rest } : others };
    }),
  );
}

/** A graded layer's knot value (kind "sld" = the SLD knots, "isld" = the absorption knots). */
export function setKnotValue(id: string, kind: "sld" | "isld", j: number, value: number): void {
  apply((m) =>
    mapLayer(m, id, (l) => {
      const g = l.graded;
      const key = kind === "sld" ? "knots" : "isld";
      const list = g?.[key];
      if (!g || !list || j >= list.length || list[j] === value) return l;
      return { ...l, graded: { ...g, [key]: list.map((v, k) => (k === j ? value : v)) } };
    }),
  );
}

/** A knot's fit settings: free or fixed and its bounds (undefined removes a bound). */
export function setKnotSetting(id: string, kind: "sld" | "isld", j: number, patch: { vary?: boolean; min?: number; max?: number }): void {
  apply((m) =>
    mapLayer(m, id, (l) => {
      const key = `${kind}${j}`;
      const cur = l.knotSettings?.[key] ?? {};
      const next = { ...cur, ...patch };
      for (const k of ["min", "max"] as const) if (k in patch && patch[k] === undefined) delete next[k];
      if (JSON.stringify(next) === JSON.stringify(cur)) return l;
      return { ...l, knotSettings: { ...l.knotSettings, [key]: next } };
    }),
  );
}

export function renameSample(id: SampleId, label: string): void {
  apply((m) =>
    m.samples.some((s) => s.id === id && s.label !== label)
      ? { ...m, samples: m.samples.map((s) => (s.id === id ? { ...s, label } : s)) }
      : m,
  );
}
