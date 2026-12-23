// Reflectometry workspace: build a WsModel from every way a model reaches the
// fit today (the layer-model panel's rows, a film-stack hand-off, the SLD
// calculator's layer, a refl1d slabs file, a mixture, a saved fit record).
// Pure. Layer ids are `layer-{i}` (`mix-layer-{i}` for the second stack): they
// are only ever compared with each other, never with a position.
//
// A layer-model `tie` becomes a constraint whose expression is the tied name,
// which compile sends back as a plain `tie`. A mixture's default ties (its
// incident medium and substrate follow the first stack's) become explicit
// constraints, so an "untied" row is simply one without a constraint.

import type { SldPreset } from "../../../lib/types";
import type { CoreField, SampleId, WsConstraint, WsLayer, WsModel, WsParam } from "../../../lib/reflWsModel";
import type { StackSeed } from "../../../store/workshopFlags";
import type { ChannelBinding } from "../reflectivity/reflFitData";
import {
  defaultVary,
  type GlobalField,
  knotName,
  paramName,
  resolveLayer,
  type FitGlobals,
  type ParamOverrides,
  type ParamSettings,
} from "../reflectivity/reflFitModel";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import { resolveBinding, restoreSetup } from "../reflectivity/reflFitRestore";
import { SECOND, FRACTION, type MixtureModel } from "../reflectivity/reflMixture";
import { stackToModelLayers } from "../reflectivity/reflStackSeed";
import { parseSlabs } from "../reflectivity/reflSlabsImport";
import type { ModelLayer, Radiation } from "../reflectivity/reflModelTypes";
import { mixtureDefaultTies, remapConstraints } from "./reflWsLayerOps";
import { wireNames } from "./reflWsCompile";
import type { Dataset } from "../../../lib/types";

export interface LegacyInput {
  layers: ModelLayer[];
  presets: SldPreset[];
  radiation: Radiation;
  channels?: ChannelBinding[];
  globals?: FitGlobals;
  overrides?: ParamOverrides;
  mixture?: MixtureModel | null;
}

type Settings = Record<string, Partial<ParamSettings>>;

function param(by: Settings, name: string, field: CoreField | GlobalField, value: number, seededVary = false): WsParam {
  const o = by[name];
  return { value, vary: o?.vary ?? (seededVary || defaultVary(field)), min: o?.min ?? null, max: o?.max ?? null };
}

function convertLayers(
  rows: ModelLayer[],
  by: Settings,
  presets: SldPreset[],
  radiation: Radiation,
  prefix: string,
  idPrefix: string,
  seedRoughness: boolean,
): WsLayer[] {
  return rows.map((row, i) => {
    const r = resolveLayer(row, presets, radiation);
    const field = (f: CoreField): WsParam => param(by, prefix + paramName(i, f), f, r[f], seedRoughness && f === "roughness" && r.fitRoughness === true);
    const layer: WsLayer = {
      id: `${idPrefix}${i}`,
      name: row.preset || (i === 0 ? "Ambient" : i === rows.length - 1 ? "Substrate" : `Layer ${i}`),
      preset: row.preset,
      thickness: field("thickness"),
      sld: field("sld"),
      isld: field("isld"),
      roughness: field("roughness"),
      msld: field("msld"),
      mangle: field("mangle"),
      perSample: {},
    };
    if (row.graded) {
      layer.graded = row.graded;
      const knotSettings: NonNullable<WsLayer["knotSettings"]> = {};
      for (const kind of ["sld", "isld"] as const) {
        row.graded[kind === "sld" ? "knots" : "isld"]?.forEach((_, j) => {
          const o = by[prefix + knotName(i, j, kind)];
          if (o && (o.vary !== undefined || o.min !== undefined || o.max !== undefined)) {
            knotSettings[`${kind}${j}`] = {
              ...(o.vary !== undefined ? { vary: o.vary } : {}),
              ...(o.min !== undefined ? { min: o.min } : {}),
              ...(o.max !== undefined ? { max: o.max } : {}),
            };
          }
        });
      }
      if (Object.keys(knotSettings).length) layer.knotSettings = knotSettings;
    }
    if (row.sldPending) layer.sldPending = true;
    if (row.sldProbe) layer.sldProbe = row.sldProbe;
    return layer;
  });
}

/** The layer-model panel's state as a one-sample WsModel. */
export function fromLegacy(input: LegacyInput): WsModel {
  const { layers, presets, radiation } = input;
  const overrides = input.overrides;
  const by: Settings = overrides && overrides.layerCount === layers.length ? overrides.byName : {};
  const globals = input.globals ?? { scale: 1, background: 0 };
  const model: WsModel = {
    engine: "collinear",
    radiation,
    layers: convertLayers(layers, by, presets, radiation, "", "layer-", true),
    samples: [{ id: "S1", label: "Sample 1" }],
    data: (input.channels ?? []).map((channel) => ({ channel, sample: "S1" as SampleId })),
    constraints: [],
    globals: {
      scale: param(by, "scale", "scale", globals.scale),
      background: param(by, "background", "background", globals.background),
      // A model built with no scale of its own starts at the default, which a bound file's intensity may replace.
      ...(input.globals ? {} : { scaleSource: "default" as const, offsetSource: "default" as const }),
    },
  };
  const m = input.mixture;
  const own: Settings = m?.overrides ?? {};
  if (m) {
    const fr = own[FRACTION];
    model.mixture = {
      layers: convertLayers(m.layers, own, presets, radiation, SECOND, "mix-layer-", false),
      fraction: { value: m.fraction, vary: fr?.vary ?? true, min: fr?.min ?? null, max: fr?.max ?? null },
    };
  }
  const known = wireNames(model);
  const constraints: WsConstraint[] = [];
  const add = (target: string, tie: string): void => {
    // A tie to a parameter that is no longer offered is dropped, as the panel does.
    if (tie && known.has(tie) && known.has(target)) constraints.push({ id: `tie:${target}`, target, expr: tie });
  };
  for (const [name, o] of Object.entries(by)) if (o.tie) add(name, o.tie);
  if (m) {
    const defaults = new Map(mixtureDefaultTies(layers.length, m.layers.length).map((c) => [c.target, c.expr]));
    for (const [target, expr] of defaults) if (own[target]?.tie === undefined) add(target, expr);
    for (const [name, o] of Object.entries(own)) if (o.tie && name.startsWith(SECOND)) add(name, o.tie);
  }
  return { ...model, constraints };
}

/** A film-stack hand-off as a model (the same rows `stackToModelLayers` builds). */
export function fromStackSeed(seed: StackSeed, radiation: Radiation, presets: SldPreset[] = []): WsModel {
  return fromLegacy({ layers: stackToModelLayers(seed, radiation), presets, radiation });
}

/** A refl1d `*-slabs.dat` text as a model, or the reason it cannot be read. */
export function fromSlabsText(text: string, radiation: Radiation, presets: SldPreset[] = []): { model: WsModel; note: string } | { error: string } {
  const res = parseSlabs(text);
  if ("error" in res) return res;
  return { model: fromLegacy({ layers: res.layers, presets, radiation }), note: res.note };
}

/** The SLD calculator's layer: a manual-SLD film just above the substrate. */
export function withSldLayer(model: WsModel, sld: number): WsModel {
  const at = model.layers.length - 1;
  const base = model.layers[Math.max(1, at - 1)];
  const p = (value: number): WsParam => ({ value, vary: false, min: null, max: null });
  let n = model.layers.length;
  while (model.layers.some((l) => l.id === `layer-${n}`)) n++;
  const film: WsLayer = {
    ...base,
    id: `layer-${n}`,
    name: "SLD layer",
    preset: "",
    graded: undefined,
    knotSettings: undefined,
    sldPending: undefined,
    sldProbe: undefined,
    thickness: p(50),
    sld: p(sld),
    isld: p(0),
    roughness: p(3),
    msld: p(0),
    mangle: p(0),
    perSample: {},
  };
  const layers = [...model.layers.slice(0, at), film, model.layers[at]];
  // The new row sits before the substrate: constraints that name the substrate by position follow it.
  const constraints = remapConstraints(model.constraints, (i) => (i >= at ? i + 1 : i));
  return { ...model, layers, constraints };
}

/** A saved fit as a model: a version 2 record carries its model; a version 1
 *  record is rebuilt the way "Restore fit setup" does. A string is the reason
 *  it cannot be restored. Channels are re-bound against the live library. */
export function fromRecord(
  record: ReflFitRecord,
  datasets: readonly Dataset[],
  presets: SldPreset[],
): { model: WsModel; skipped: string[] } | string {
  if (record.version >= 2 && record.model.ws) {
    const skipped: string[] = [];
    const data = record.model.ws.data.flatMap((d, i) => {
      const saved = record.request.channels[i];
      const b = saved ? resolveBinding(saved, datasets.find((x) => x.id === saved.datasetId), i + 1) : "missing channel";
      if (typeof b === "string") {
        skipped.push(b);
        return [];
      }
      return [{ ...d, channel: b }];
    });
    if (data.length === 0) return `cannot restore this fit: ${skipped.join("; ")}`;
    return { model: { ...record.model.ws, data }, skipped };
  }
  const setup = restoreSetup(record, datasets, presets);
  if (typeof setup === "string") return setup;
  const model = fromLegacy({
    layers: setup.layers,
    presets,
    radiation: setup.radiation,
    channels: setup.channels,
    globals: setup.globals,
    overrides: setup.overrides,
    mixture: setup.mixture,
  });
  return { model, skipped: setup.skipped };
}
