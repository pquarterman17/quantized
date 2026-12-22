// Test fixtures for the model pane: a four-row model in the real store.

import type { WsLayer, WsModel, WsParam } from "./reflWsTypes";
import { useReflWorkspace } from "../../../store/reflWorkspace";

const p = (value: number, vary = false): WsParam => ({ value, vary, min: null, max: null });

export const layer = (id: string, name: string, thickness: number, sld = 4e-6): WsLayer => ({
  id,
  name,
  preset: "",
  thickness: p(thickness),
  sld: p(sld),
  isld: p(0),
  roughness: p(5),
  msld: p(0),
  mangle: p(0),
  perSample: {},
});

export const polarizedData: WsModel["data"] = [
  {
    channel: { datasetId: "d1", rCol: 1, drCol: null, dqCol: null, dqIsFwhm: false, spin: "+" },
    sample: "S1",
  },
];

export function makeModel(extra: Partial<WsModel> = {}): WsModel {
  return {
    engine: "collinear",
    radiation: "neutron",
    layers: [layer("amb", "Air", 0, 0), layer("a", "Film", 100), layer("b", "Cap", 200), layer("sub", "Silicon", 0, 2e-6)],
    samples: [{ id: "S1", label: "Sample 1" }],
    data: [],
    constraints: [],
    globals: { scale: p(1), background: p(0) },
    ...extra,
  };
}

export function loadModel(model: WsModel = makeModel()): void {
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useReflWorkspace.getState().setModel(model);
}

export const layerIds = (): string[] => useReflWorkspace.getState().model!.layers.map((l) => l.id);
