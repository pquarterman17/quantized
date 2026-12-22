// Reflectometry workspace: the values a data set may have of its own besides its layers: scale, background, angle offset and
// sample broadening. The primary data set (S1) and every data set that has none of its own use the model's `globals`
// (wire names `scale`, `background`, `theta_offset`, `sample_broadening`); a data set with its own is sent as
// `S{k}.scale` and so on, and the channels of that data set name it (ReflFitChannel.scale ...). Pure.

import type { SampleId, SetField, WsModel, WsParam, WsSample } from "../../../lib/reflWsModel";
import { defaultBounds } from "../reflectivity/reflFitModel";
import type { WireParam } from "./reflWsCompile";

interface FieldInfo {
  wire: SetField;
  global: "scale" | "background" | "thetaOffset" | "broadening";
  label: string;
}

export const SET_FIELDS: readonly FieldInfo[] = [
  { wire: "scale", global: "scale", label: "Scale" },
  { wire: "background", global: "background", label: "Background" },
  { wire: "theta_offset", global: "thetaOffset", label: "Angle offset" },
  { wire: "sample_broadening", global: "broadening", label: "Sample broadening" },
];

export const infoOf = (wire: SetField): FieldInfo => SET_FIELDS.find((f) => f.wire === wire) as FieldInfo;

/** The wire name of a data set's own value of `wire`. */
export const setWire = (id: SampleId, wire: SetField): string => `${id}.${wire}`;

/** [min, max] around a start value: the two instrument values are small angles in degrees. */
function bounds(wire: SetField, value: number): [number, number] {
  if (wire === "theta_offset") return [Math.min(-0.2, value), Math.max(0.2, value)];
  if (wire === "sample_broadening") return [Math.min(0, value), Math.max(0.2, 2 * value)];
  return defaultBounds(wire, value);
}

function wireRow(name: string, wire: SetField, p: WsParam): WireParam {
  const [lo, hi] = bounds(wire, p.value);
  return { name, value: p.value, vary: p.vary, min: p.min ?? lo, max: p.max ?? hi, tie: null };
}

const sampleOf = (m: WsModel, id: SampleId): WsSample | undefined => m.samples.find((s) => s.id === id);

/** The data set's OWN value, or undefined when it follows the primary's. S1 is the primary: its value is the model's. */
export function ownValue(m: WsModel, id: SampleId, wire: SetField): WsParam | undefined {
  return id === "S1" ? undefined : sampleOf(m, id)?.[infoOf(wire).global as "scale"];
}

/** The value a data set uses: its own, else the model's (undefined = the value is not used at all). */
export function valueOf(m: WsModel, id: SampleId, wire: SetField): WsParam | undefined {
  return ownValue(m, id, wire) ?? m.globals[infoOf(wire).global];
}

/** The model's own rows for the two instrument values (absent from the request while the model does not use them). */
export function globalSetRows(m: WsModel): WireParam[] {
  const out: WireParam[] = [];
  for (const f of SET_FIELDS.slice(2)) {
    const p = m.globals[f.global];
    if (p) out.push(wireRow(f.wire, f.wire, p));
  }
  return out;
}

/** The rows of the data sets that have values of their own, for the data sets in use. */
export function ownSetRows(m: WsModel, used: ReadonlySet<string>): WireParam[] {
  const out: WireParam[] = [];
  for (const s of m.samples) {
    if (s.id === "S1" || !used.has(s.id)) continue;
    for (const f of SET_FIELDS) {
      const p = s[f.global as "scale"];
      if (p) out.push(wireRow(setWire(s.id, f.wire), f.wire, p));
    }
  }
  return out;
}

/** The names a data set's channels send (only the ones that differ from the default name). */
export function channelNames(m: WsModel, id: SampleId): Partial<Record<SetField, string>> {
  const out: Partial<Record<SetField, string>> = {};
  for (const f of SET_FIELDS) if (ownValue(m, id, f.wire)) out[f.wire] = setWire(id, f.wire);
  return out;
}

/** True when this wire name is one of the data sets' own instrument values. */
export const isSetWire = (name: string): boolean => /^S[2-8]\.(?:scale|background|theta_offset|sample_broadening)$/.test(name);

/** The model with a data set's own value written (or taken away with `undefined`: it follows the primary again). */
export function withOwnValue(m: WsModel, id: SampleId, wire: SetField, p: WsParam | undefined): WsModel {
  if (id === "S1") return m;
  const key = infoOf(wire).global as "scale";
  return {
    ...m,
    samples: m.samples.map((s) => {
      if (s.id !== id) return s;
      if (p === undefined) {
        const { [key]: _gone, ...rest } = s;
        return rest;
      }
      return { ...s, [key]: p };
    }),
  };
}
