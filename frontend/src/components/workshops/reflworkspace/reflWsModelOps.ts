// Reflectometry workspace: the model edits the shell owns (a material for a
// layer, the radiation, the starter model, fitted values written back, the
// layers a saved record keeps). Pure: no React, no store.
//
// A layer keeps its material NAME (`preset`) next to the numbers the fit uses;
// the name is only trusted while the numbers still equal what that material
// gives for the radiation (`materialOf`), so editing a preset layer's SLD turns
// it into a custom one without a second source of truth.

import type { SldPreset } from "../../../lib/types";
import type { LayerField, Radiation, SetField, WsLayer, WsModel, WsParam, WsRepeat } from "../../../lib/reflWsModel";
import { infoOf } from "./reflWsSetValues";
import { orderedGroups } from "../../../lib/reflWsRepeat";
import { fromLegacy } from "./reflWsFromLegacy";
import { rebaseOwn } from "../../../lib/reflWsDomain";
import { resolveLayer } from "../reflectivity/reflFitModel";
import { defaultLayerName, type ModelLayer } from "../reflectivity/reflModelTypes";

/** A sensible starter stack: vacuum / 200 Å nickel film / silicon substrate. */
export const STARTER_LAYERS: ModelLayer[] = [
  { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
  { preset: "Nickel", thickness: 200, roughness: 5, sld: 0 },
  { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
];

export function starterModel(presets: SldPreset[], radiation: Radiation): WsModel {
  return fromLegacy({ layers: STARTER_LAYERS, presets, radiation });
}

/** The layer as the legacy resolver reads it, for a given material name. */
function asRow(l: WsLayer, preset: string): ModelLayer {
  return { preset, thickness: l.thickness.value, roughness: l.roughness.value, sld: l.sld.value, isld: l.isld.value, msld: l.msld.value, mangle: l.mangle.value };
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-12 + 1e-9 * Math.max(Math.abs(a), Math.abs(b));

/** The material the layer's numbers are, or "" for a custom one. */
export function materialOf(l: WsLayer, presets: SldPreset[], radiation: Radiation): string {
  if (l.preset === "" || l.graded) return "";
  const r = resolveLayer(asRow(l, l.preset), presets, radiation);
  return presets.some((p) => p.name === l.preset) && near(r.sld, l.sld.value) && near(r.isld, l.isld.value) ? l.preset : "";
}

const withValue = (p: WsParam, value: number): WsParam => (p.value === value ? p : { ...p, value });

function setMaterial(l: WsLayer, preset: string, presets: SldPreset[], radiation: Radiation): WsLayer {
  if (preset === "") return l.preset === "" ? l : { ...l, preset: "" };
  const r = resolveLayer(asRow(l, preset), presets, radiation);
  return {
    ...l,
    preset,
    sldPending: undefined,
    sldProbe: undefined,
    sld: withValue(l.sld, r.sld),
    isld: l.graded ? l.isld : withValue(l.isld, r.isld),
  };
}

/** Give a layer a material ("" = custom: keep the numbers). */
export function withMaterial(m: WsModel, layerId: string, preset: string, presets: SldPreset[]): WsModel {
  const at = m.layers.findIndex((l) => l.id === layerId);
  if (at < 0) return m;
  const next = setMaterial(m.layers[at], preset, presets, m.radiation);
  return next === m.layers[at] ? m : { ...m, layers: m.layers.map((l, i) => (i === at ? next : l)) };
}

/** Switch the radiation: a layer that still IS its material takes that material's values for it. */
export function withRadiation(m: WsModel, radiation: Radiation, presets: SldPreset[]): WsModel {
  if (m.radiation === radiation) return m;
  const move = (l: WsLayer): WsLayer => {
    const own = materialOf(l, presets, m.radiation);
    return own ? setMaterial(l, own, presets, radiation) : l;
  };
  return { ...m, radiation, layers: m.layers.map(move), ...(m.mixture ? { mixture: { ...m.mixture, layers: m.mixture.layers.map(move) } } : {}) };
}

/** The primary stack as the legacy layer rows a saved record keeps. */
export function toModelLayers(layers: readonly WsLayer[], presets: SldPreset[], radiation: Radiation): ModelLayer[] {
  return layers.map((l, i) => {
    const preset = materialOf(l, presets, radiation);
    const name = l.name.trim();
    return {
      ...(name && name !== defaultLayerName(preset, i, layers.length) ? { name } : {}),
      preset,
      thickness: l.thickness.value,
      roughness: l.roughness.value,
      sld: l.sld.value,
      isld: l.isld.value,
      msld: l.msld.value,
      ...(l.mangle.value !== 0 ? { mangle: l.mangle.value } : {}),
      ...(l.graded ? { graded: l.graded } : {}),
      ...(l.sldPending ? { sldPending: true } : {}),
      ...(l.sldProbe ? { sldProbe: l.sldProbe } : {}),
    };
  });
}

const SETCELL = /^(S[2-8])\.(scale|background|theta_offset|sample_broadening)$/;
const CELL = /^(?:(S[2-8])\.)?L(\d+)\.(thickness|sld|isld|roughness|msld|mangle|dead_above|dead_below)$/;
const KNOT = /^L(\d+)\.knot(\d+)\.(sld|isld)$/;
const TOP = /^(B\.)?repeat(\d+)\.top_roughness$/;
const DRIFT = /^(B\.)?repeat(\d+)\.(thickness|roughness)_drift$/;
const MIX = /^B\.L(\d+)\.(thickness|sld|isld|roughness|msld|mangle|dead_above|dead_below)$/;

function patchLayer(layers: WsLayer[], at: number, fn: (l: WsLayer) => WsLayer): WsLayer[] {
  if (at < 0 || at >= layers.length) return layers;
  const next = fn(layers[at]);
  return next === layers[at] ? layers : layers.map((l, i) => (i === at ? next : l));
}

/** Write fitted values (by wire name) into the model: values only; vary, bounds and constraints stay. */
export function applyFitted(m: WsModel, values: Readonly<Record<string, number>>): WsModel {
  let layers = m.layers;
  let mixture = m.mixture;
  let globals = m.globals;
  let repeats = m.repeats;
  let samples = m.samples;
  for (const [name, value] of Object.entries(values)) {
    if (!Number.isFinite(value)) continue;
    let hit: RegExpExecArray | null;
    if (name === "scale" || name === "background") {
      const moved = withValue(globals[name], value);
      if (moved === globals[name]) continue;
      // A fitted scale is a result, not the file's seed.
      const { scaleSource: _gone, ...rest } = globals;
      globals = name === "scale" ? { ...rest, scale: moved } : { ...globals, [name]: moved };
    } else if (name === "theta_offset" || name === "sample_broadening") {
      const key = name === "theta_offset" ? "thetaOffset" : "broadening";
      const cur = globals[key];
      const moved = cur && withValue(cur, value);
      if (!cur || moved === cur) continue;
      // A fitted offset is a result, not the file's seed.
      const { offsetSource: _gone, ...rest } = globals;
      globals = key === "thetaOffset" ? { ...rest, [key]: moved } : { ...globals, [key]: moved };
    } else if ((hit = SETCELL.exec(name))) {
      const key = infoOf(hit[2] as SetField).global as "scale";
      samples = samples.map((smp) => (smp.id === hit?.[1] && smp[key] ? { ...smp, [key]: withValue(smp[key] as WsParam, value) } : smp));
    } else if (name === "mix.fraction") {
      if (mixture) mixture = { ...mixture, fraction: withValue(mixture.fraction, value) };
    } else if (name === "mix.moment_scale" || name === "mix.moment_angle") {
      const key = name === "mix.moment_scale" ? "scale" : "angle";
      if (mixture?.moment) mixture = { ...mixture, moment: { ...mixture.moment, [key]: withValue(mixture.moment[key], value) } };
    } else if ((hit = TOP.exec(name))) {
      const second = hit[1] !== undefined;
      const stackLayers = second ? mixture?.layers : layers;
      const groups = orderedGroups(stackLayers ?? [], second ? mixture?.repeats : repeats);
      const hitGroup = groups[Number(hit[2]) - 1]?.group;
      const patch = (list: WsRepeat[] | undefined): WsRepeat[] | undefined =>
        list?.map((g) => (g === hitGroup && g.topRoughness ? { ...g, topRoughness: withValue(g.topRoughness, value) } : g));
      if (second && mixture) mixture = { ...mixture, repeats: patch(mixture.repeats) };
      else if (!second) repeats = patch(repeats);
    } else if ((hit = DRIFT.exec(name))) {
      const second = hit[1] !== undefined;
      const groups = orderedGroups((second ? mixture?.layers : layers) ?? [], second ? mixture?.repeats : repeats);
      const hitGroup = groups[Number(hit[2]) - 1]?.group;
      const which = hit[3] as "thickness" | "roughness";
      const patch = (list: WsRepeat[] | undefined): WsRepeat[] | undefined =>
        list?.map((g) => (g === hitGroup && g.drift ? { ...g, drift: { ...g.drift, [which]: withValue(g.drift[which], value) } } : g));
      if (second && mixture) mixture = { ...mixture, repeats: patch(mixture.repeats) };
      else if (!second) repeats = patch(repeats);
    } else if ((hit = CELL.exec(name))) {
      const [, sample, index, field] = hit;
      const f = field as LayerField;
      layers = patchLayer(layers, Number(index), (l) => {
        if (!sample) return l[f] ? { ...l, [f]: withValue(l[f] as WsParam, value) } : l;
        const cell = l.perSample[sample as "S2"]?.[f];
        return cell ? { ...l, perSample: { ...l.perSample, [sample]: { ...l.perSample[sample as "S2"], [f]: withValue(cell, value) } } } : l;
      });
    } else if ((hit = KNOT.exec(name))) {
      const [, index, knot, kind] = hit;
      layers = patchLayer(layers, Number(index), (l) => {
        const g = l.graded;
        const key = kind === "sld" ? "knots" : "isld";
        const list = g?.[key];
        if (!g || !list || Number(knot) >= list.length) return l;
        return { ...l, graded: { ...g, [key]: list.map((v, j) => (j === Number(knot) ? value : v)) } };
      });
    } else if ((hit = MIX.exec(name)) && mixture) {
      const [, index, field] = hit;
      const f = field as LayerField;
      mixture = { ...mixture, layers: patchLayer(mixture.layers, Number(index), (l) => (l[f] ? { ...l, [f]: withValue(l[f] as WsParam, value) } : l)) };
    }
  }
  if (layers === m.layers && mixture === m.mixture && globals === m.globals && repeats === m.repeats && samples.every((x, i) => x === m.samples[i])) return m;
  return rebaseOwn({ ...m, layers, globals, samples, ...(mixture ? { mixture } : {}), ...(repeats ? { repeats } : {}) });
}
