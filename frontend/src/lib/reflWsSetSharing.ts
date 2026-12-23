// Reflectometry workspace: how a data set's own scale, background, angle offset and sample broadening are shared between the
// data sets: the same four states as a layer value (reflWsFamily.ts). Pure.
//
// The primary data set's value is the model's `globals` (wire `scale`); another data set's own value is its sample's
// `scale` ... (wire `S2.scale`), sent as that data set's channel names; no own value = follows the primary. The values a data
// set gave up are kept on the sample.

import { applyFamily, familyCell, familyValue, readFamily, setFamilyFree, setFamilyLimits, setFamilyValue, type Choice, type Family, type Sharing } from "./reflWsFamily";
import type { SampleId, SetField, WsModel, WsParam, WsSample } from "./reflWsModel";

type Key = "scale" | "background" | "thetaOffset" | "broadening";

const KEY: Record<SetField, Key> = { scale: "scale", background: "background", theta_offset: "thetaOffset", sample_broadening: "broadening" };
const WIRE = /^(?:(S[2-8])\.)?(scale|background|theta_offset|sample_broadening)$/;

const mapSample = (m: WsModel, id: SampleId, fn: (s: WsSample) => WsSample): WsModel => ({ ...m, samples: m.samples.map((s) => (s.id === id ? fn(s) : s)) });

/** Where the cells of one of a data set's values live. */
export function setFamily(field: SetField): Family {
  const key = KEY[field];
  return {
    wire: (_m, id) => (id === "S1" ? field : `${id}.${field}`),
    sampleOf: (_m, name) => {
      const hit = WIRE.exec(name.trim());
      return hit && hit[2] === field ? ((hit[1] ?? "S1") as SampleId) : null;
    },
    own: (m, id) => (id === "S1" ? m.globals[key] : m.samples.find((s) => s.id === id)?.[key]),
    put: (m, id, p) => {
      if (id !== "S1") return mapSample(m, id, (s) => ({ ...s, [key]: p }));
      // An edit makes the scale the user's: the file's intensity no longer re-seeds it.
      const { scaleSource, ...rest } = m.globals;
      const moved = key === "scale" && p.value !== m.globals.scale.value;
      const globals: typeof m.globals = { ...(moved ? rest : { ...rest, ...(scaleSource ? { scaleSource } : {}) }), [key]: p };
      if (key === "thetaOffset") delete globals.offsetSource;
      return { ...m, globals };
    },
    drop: (m, id) =>
      mapSample(m, id, (s) => {
        const { [key]: _gone, ...rest } = s;
        return rest;
      }),
    kept: (m, id) => m.samples.find((s) => s.id === id)?.kept?.[field],
    keep: (m, id, p) => mapSample(m, id, (s) => ({ ...s, kept: { ...s.kept, [field]: p } })),
    blank: { value: 0, vary: false, min: null, max: null },
  };
}

export const readSetSharing = (m: WsModel, field: SetField): Sharing => readFamily(m, setFamily(field));
export const setValueOf = (m: WsModel, field: SetField, id: SampleId): WsParam => familyValue(m, setFamily(field), id);
export const setCellOf = (m: WsModel, field: SetField, id: SampleId): string => familyCell(m, setFamily(field), id);
export const applySetSharing = (m: WsModel, field: SetField, choice: Choice): WsModel | { refused: string } => applyFamily(m, setFamily(field), choice);
export const setSetValue = (m: WsModel, field: SetField, id: SampleId, patch: Partial<WsParam>): WsModel => setFamilyValue(m, setFamily(field), id, patch);
export const setSetLimits = (m: WsModel, field: SetField, limits: { min?: number | null; max?: number | null }): WsModel => setFamilyLimits(m, setFamily(field), limits);
export const setSetFree = (m: WsModel, field: SetField, free: boolean): WsModel => setFamilyFree(m, setFamily(field), free);
