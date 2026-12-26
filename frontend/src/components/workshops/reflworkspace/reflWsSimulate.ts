// Reflectometry workspace: "Simulate R(Q)" and "SLD profile" of the model as it stands, added to the
// library as datasets (the legacy Model mode's two buttons). Graded layers are expanded into their
// microslabs first, as the fit sends them.

import { reflSimulate, reflSldProfile, type ReflLayer } from "../../../lib/api/reflectivity";
import type { DataStruct, SldPreset } from "../../../lib/types";
import { addModelOutput } from "../../../store/commitModelOutput";
import { DEPTH_AXIS, Q_AXIS } from "../reflectivity/reflAxisMeta";
import { resolveLayer } from "../reflectivity/reflFitModel";
import { expandGraded } from "../reflectivity/reflGraded";
import { seededModelBlock } from "../reflectivity/reflStackSeed";
import type { WsModel } from "./reflWsTypes";
import { toModelLayers } from "./reflWsModelOps";
import { plainRepeats } from "./reflWsRepeatCompile";

export interface QGrid {
  qMin: number;
  qMax: number;
  nPoints: number;
  /** dQ/Q (1 sigma); 0 = off. */
  resolution: number;
}

export const DEFAULT_GRID: QGrid = { qMin: 0.005, qMax: 0.25, nPoints: 400, resolution: 0 };

/** The primary stack as [thickness, SLD, absorption, roughness] rows, graded layers expanded; throws a plain sentence when it cannot be drawn. */
export async function modelRows(model: WsModel, presets: SldPreset[]): Promise<ReflLayer[]> {
  const rows = toModelLayers(model.layers, presets, model.radiation);
  const block = seededModelBlock(rows, model.radiation);
  if (block) throw new Error(block);
  const api = rows.map((row): ReflLayer => {
    const r = resolveLayer(row, presets, model.radiation);
    return [r.thickness, r.sld, r.isld, r.roughness];
  });
  return expandGraded(api, rows);
}

/** The rows and the repeat blocks the plain routes take: a graded layer inside a group is written out as its slabs, so the
 *  block's first/last rows are counted through each layer's slab count. */
export async function modelRequest(model: WsModel, presets: SldPreset[]): Promise<{ layers: ReflLayer[]; repeats?: ReturnType<typeof plainRepeats> }> {
  const layers = await modelRows(model, presets);
  if (!model.repeats?.length) return { layers };
  const rows = toModelLayers(model.layers, presets, model.radiation);
  const last = rows.length - 1;
  const sizes: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (i === 0 || i === last || !rows[i].graded) {
      sizes.push(1);
      continue;
    }
    const api = [0, i, last].map((k): ReflLayer => {
      const r = resolveLayer(rows[k], presets, model.radiation);
      return [r.thickness, r.sld, r.isld, r.roughness];
    });
    sizes.push((await expandGraded(api, [rows[0], rows[i], rows[last]])).length - 2);
  }
  return { layers, repeats: plainRepeats(model, sizes) };
}

export async function simulateToLibrary(model: WsModel, presets: SldPreset[], grid: QGrid): Promise<void> {
  const { layers, repeats } = await modelRequest(model, presets);
  const res = await reflSimulate({
    layers,
    ...(repeats?.length ? { repeats } : {}),
    q_min: grid.qMin,
    q_max: grid.qMax,
    n_points: grid.nPoints,
    resolution: grid.resolution > 0 ? grid.resolution : null,
  });
  const data: DataStruct = {
    time: res.q,
    values: res.r.map((v) => [v ?? Number.NaN]),
    labels: ["Reflectivity"],
    units: ["a.u."],
    metadata: { ...Q_AXIS, source: "reflectivity-sim", technique: "reflectometry", radiation: model.radiation, layers: model.layers.length, repeats: model.repeats?.map((g) => g.count) ?? [], graded: model.layers.filter((l) => l.graded).length },
  };
  addModelOutput("reflectivity-sim", "reflectivity model", data, `simulated R(Q) — ${res.q.length} points`);
}

export async function sldProfileToLibrary(model: WsModel, presets: SldPreset[]): Promise<void> {
  const { layers, repeats } = await modelRequest(model, presets);
  const res = await reflSldProfile({ layers, ...(repeats?.length ? { repeats } : {}) });
  const data: DataStruct = {
    time: res.z,
    values: res.sld.map((v) => [v ?? Number.NaN]),
    labels: ["SLD"],
    units: ["Å⁻²"],
    metadata: { ...DEPTH_AXIS, source: "reflectivity-sld", radiation: model.radiation, layers: model.layers.length, repeats: model.repeats?.map((g) => g.count) ?? [], graded: model.layers.filter((l) => l.graded).length },
  };
  addModelOutput("reflectivity-sld", "SLD profile", data, `SLD profile — ${res.z.length} points`);
}
