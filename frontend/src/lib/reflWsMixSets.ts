// Reflectometry workspace: a magnetic domain's share of the area and its moment (size factor and angle), when several data
// sets are fitted together. The same four states as any value (reflWsFamily.ts): the first data set's value is the mixture's
// (`mix.fraction`, `mix.moment_scale`, `mix.moment_angle`); another data set's own value is its sample's `mix` cell, sent as
// `S2.mix.fraction` and so on; a data set without one follows the first (calc/refl_mixture.py `_mix_name`). Pure.

import { DOMAIN_MOMENT } from "./reflWsDomain";
import { applyFamily, familyCell, familyValue, readFamily, setFamilyFree, setFamilyLimits, setFamilyValue, type Choice, type Family, type Sharing } from "./reflWsFamily";
import type { MixField, SampleId, WsModel, WsParam, WsSample } from "./reflWsModel";

export const MIX_FIELDS: readonly MixField[] = ["fraction", "moment_scale", "moment_angle"];
export const MIX_WIRE: Record<MixField, string> = { fraction: "mix.fraction", moment_scale: "mix.moment_scale", moment_angle: "mix.moment_angle" };
const WIRE = /^(?:(S[2-8])\.)?mix\.(fraction|moment_scale|moment_angle)$/;

/** True when this wire name is a data set's own value of the mixture (not the first data set's). */
export const isMixSetWire = (name: string): boolean => /^S[2-8]\.mix\.(?:fraction|moment_scale|moment_angle)$/.test(name);

const mapSample = (m: WsModel, id: SampleId, fn: (s: WsSample) => WsSample): WsModel => ({ ...m, samples: m.samples.map((s) => (s.id === id ? fn(s) : s)) });

function primary(m: WsModel, f: MixField): WsParam | undefined {
  const mix = m.mixture;
  if (!mix) return undefined;
  if (f === "fraction") return mix.fraction;
  const moment = mix.moment ?? DOMAIN_MOMENT;
  return f === "moment_scale" ? moment.scale : moment.angle;
}

function setPrimary(m: WsModel, f: MixField, p: WsParam): WsModel {
  const mix = m.mixture;
  if (!mix) return m;
  if (f === "fraction") return { ...m, mixture: { ...mix, fraction: p } };
  const moment = mix.moment ?? DOMAIN_MOMENT;
  return { ...m, mixture: { ...mix, moment: f === "moment_scale" ? { ...moment, scale: p } : { ...moment, angle: p } } };
}

export function mixFamily(field: MixField): Family {
  return {
    wire: (_m, id) => (id === "S1" ? MIX_WIRE[field] : `${id}.${MIX_WIRE[field]}`),
    sampleOf: (_m, name) => {
      const hit = WIRE.exec(name.trim());
      return hit && hit[2] === field ? ((hit[1] ?? "S1") as SampleId) : null;
    },
    own: (m, id) => (id === "S1" ? primary(m, field) : m.samples.find((s) => s.id === id)?.mix?.[field]),
    put: (m, id, p) => (id === "S1" ? setPrimary(m, field, p) : mapSample(m, id, (s) => ({ ...s, mix: { ...s.mix, [field]: p } }))),
    drop: (m, id) =>
      mapSample(m, id, (s) => {
        const { [field]: _gone, ...rest } = s.mix ?? {};
        const { mix: _m, ...others } = s;
        return Object.keys(rest).length ? { ...others, mix: rest } : others;
      }),
    kept: (m, id) => m.samples.find((s) => s.id === id)?.mixKept?.[field],
    keep: (m, id, p) => mapSample(m, id, (s) => ({ ...s, mixKept: { ...s.mixKept, [field]: p } })),
    blank: { value: 0, vary: false, min: null, max: null },
  };
}

export const readMixSharing = (m: WsModel, f: MixField): Sharing => readFamily(m, mixFamily(f));
export const mixValueOf = (m: WsModel, f: MixField, id: SampleId): WsParam => familyValue(m, mixFamily(f), id);
export const mixCellOf = (m: WsModel, f: MixField, id: SampleId): string => familyCell(m, mixFamily(f), id);
export const applyMixSharing = (m: WsModel, f: MixField, c: Choice): WsModel | { refused: string } => applyFamily(m, mixFamily(f), c);
export const setMixValue = (m: WsModel, f: MixField, id: SampleId, patch: Partial<WsParam>): WsModel => setFamilyValue(m, mixFamily(f), id, patch);
export const setMixLimits = (m: WsModel, f: MixField, l: { min?: number | null; max?: number | null }): WsModel => setFamilyLimits(m, mixFamily(f), l);
export const setMixFree = (m: WsModel, f: MixField, free: boolean): WsModel => setFamilyFree(m, mixFamily(f), free);
