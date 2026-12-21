// Reflectivity fit — state of the optional "mixture of two stacks" (off by default).
// Owned by ReflectivityPanel next to the layer model so it survives a Model / Fit switch;
// useReflFit reads it through the small `MixtureHandle`. The rules live in reflMixture.ts
// and calc/refl_mixture.py.

import { useState } from "react";

import type { SldPreset } from "../../../lib/types";
import {
  applySecond,
  followTies,
  isMixtureName,
  mixtureRows,
  setSecondValue,
  startLayers,
  type MixtureModel,
  type MixtureStart,
} from "./reflMixture";
import type { FitParamRow, ParamSettings } from "./reflFitModel";
import type { ModelLayer, Radiation } from "./useReflectivity";

/** What the fit needs from the mixture. */
export interface MixtureHandle {
  /** The rows to append to the parameter table, [] while the mixture is off. */
  rows: (firstCount: number, presets: SldPreset[], radiation: Radiation, withMsld: boolean) => FitParamRow[];
  /** Takes the edit when `name` is the mixture's (returns true), else false. */
  setParam: (name: string, patch: Partial<ParamSettings> & { value?: number }, presets: SldPreset[], radiation: Radiation) => boolean;
  apply: (params: { name: string; value: number }[], presets: SldPreset[], radiation: Radiation) => void;
  /** The second stack and its share while the option is on (what a saved fit keeps), else null. */
  snapshot: MixtureModel | null;
  /** Put the option back as a saved fit had it (null: off). */
  restore: (m: MixtureModel | null) => void;
  /** Bumped by every change, so the fit's rows are rebuilt. */
  version: number;
}

export interface ReflMixtureState extends MixtureHandle {
  on: boolean;
  layers: ModelLayer[];
  setOn: (on: boolean, first: ModelLayer[], how: MixtureStart) => void;
  updateLayer: (index: number, patch: Partial<ModelLayer>) => void;
  /** Replace the second stack's layers (a loaded slab table). */
  loadLayers: (layers: ModelLayer[]) => void;
  addLayer: () => void;
  removeLayer: (index: number) => void;
}

const INITIAL: MixtureModel = { layers: [], fraction: 0.1, overrides: {} };

export function useReflMixture(): ReflMixtureState {
  const [on, setOnState] = useState(false);
  const [m, setM] = useState<MixtureModel>(INITIAL);
  const [version, setVersion] = useState(0);
  const set = (next: MixtureModel): void => {
    setM(next);
    setVersion((v) => v + 1);
  };
  return {
    on,
    layers: m.layers,
    version,
    snapshot: on ? m : null,
    restore: (next) => {
      setOnState(next !== null);
      set(next ?? INITIAL);
    },
    setOn: (value, first, how) => {
      setOnState(value);
      if (value && m.layers.length === 0) set({ ...m, layers: startLayers(first, how) });
      else setVersion((v) => v + 1);
    },
    rows: (firstCount, presets, radiation, withMsld) =>
      on ? followTies(mixtureRows(m, firstCount, presets, radiation, withMsld)) : [],
    setParam: (name, patch, presets, radiation) => {
      if (!isMixtureName(name)) return false;
      const { value, ...rest } = patch;
      let next = m;
      if (value !== undefined && Number.isFinite(value)) next = setSecondValue(next, presets, radiation, name, value) ?? next;
      if (Object.keys(rest).length) next = { ...next, overrides: { ...next.overrides, [name]: { ...next.overrides[name], ...rest } } };
      set(next);
      return true;
    },
    apply: (params, presets, radiation) => {
      if (on) set(applySecond(m, presets, radiation, params));
    },
    loadLayers: (layers) => set({ ...m, layers, overrides: {} }),
    updateLayer: (index, patch) => set({ ...m, layers: m.layers.map((l, i) => (i === index ? { ...l, ...patch } : l)) }),
    addLayer: () => {
      const film: ModelLayer = { preset: "Silicon Oxide", thickness: 50, roughness: 3, sld: 0 };
      set({ ...m, layers: [...m.layers.slice(0, -1), film, m.layers[m.layers.length - 1]], overrides: {} });
    },
    removeLayer: (index) => {
      if (m.layers.length > 2) set({ ...m, layers: m.layers.filter((_, i) => i !== index), overrides: {} });
    },
  };
}
