// Model pane: the edits the store has no action for yet (layer name, graded
// profile, override removal, sample label). Each goes through `setModel` and
// restores the selection, which `setModel` resets. When the store grows
// matching actions, swap them in here and nothing else changes.

import type { LayerField, SampleId, WsGradedProfile, WsLayer, WsModel } from "./reflWsTypes";
import { useReflWorkspace } from "../../../store/reflWorkspace";

function apply(edit: (m: WsModel) => WsModel): void {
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

export function renameSample(id: SampleId, label: string): void {
  apply((m) =>
    m.samples.some((s) => s.id === id && s.label !== label)
      ? { ...m, samples: m.samples.map((s) => (s.id === id ? { ...s, label } : s)) }
      : m,
  );
}
