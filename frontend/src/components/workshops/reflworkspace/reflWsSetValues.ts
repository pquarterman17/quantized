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

/** [min, max] around a start value when none is typed: the two instrument values are small angles in degrees. */
export function setDefaultLimits(wire: SetField, value: number): [number, number] {
  if (wire === "theta_offset") return [Math.min(-0.2, value), Math.max(0.2, value)];
  if (wire === "sample_broadening") return [Math.min(0, value), Math.max(0.2, 2 * value)];
  return defaultBounds(wire, value);
}

function wireRow(name: string, wire: SetField, p: WsParam): WireParam {
  const [lo, hi] = setDefaultLimits(wire, p.value);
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

const zero = (): WsParam => ({ value: 0, vary: false, min: null, max: null });

/** What the screen shows for a data set's `wire` value: its own, else the shared one, else (an instrument value nobody has used) 0 fixed. */
export function shownValue(m: WsModel, id: SampleId, wire: SetField): WsParam {
  return valueOf(m, id, wire) ?? zero();
}

/** Does this data set have a value of its own (it is "separate"), as opposed to following the shared one? */
export const hasOwn = (m: WsModel, id: SampleId, wire: SetField): boolean => ownValue(m, id, wire) !== undefined;

/** Edit the value a data set shows. A data set with a value of its own edits that; otherwise it edits the shared one (one value for all data):
 *  typing in a field never gives a data set a value of its own by surprise. */
export function patchSetValue(m: WsModel, id: SampleId, wire: SetField, patch: Partial<WsParam>): WsModel {
  const own = ownValue(m, id, wire);
  if (own) {
    const next = { ...own, ...patch };
    return next.value === own.value && next.vary === own.vary && next.min === own.min && next.max === own.max ? m : withOwnValue(m, id, wire, next);
  }
  const key = infoOf(wire).global;
  const cur = m.globals[key] ?? zero();
  const next = { ...cur, ...patch };
  if (m.globals[key] && next.value === cur.value && next.vary === cur.vary && next.min === cur.min && next.max === cur.max) return m;
  // An edit makes the scale the user's: the file's intensity no longer re-seeds it.
  const { scaleSource: _gone, ...rest } = m.globals;
  const { offsetSource: _off, ...others } = m.globals;
  return { ...m, globals: key === "scale" ? { ...rest, scale: next } : { ...(key === "thetaOffset" ? others : m.globals), [key]: next } };
}

/** Give a data set its own value, starting from the shared one (`on`), or let it follow the shared one again. */
export function setOwn(m: WsModel, id: SampleId, wire: SetField, on: boolean): WsModel {
  if (id === "S1" || on === hasOwn(m, id, wire)) return m;
  return withOwnValue(m, id, wire, on ? { ...shownValue(m, id, wire) } : undefined);
}

/** The beam's angular divergence of a data set (degrees, FWHM); null takes it away. */
export function setDivergence(m: WsModel, id: SampleId, value: number | null): WsModel {
  return { ...m, samples: m.samples.map((s) => (s.id !== id ? s : value === null ? omitDivergence(s) : { ...s, divergence: value })) };
}

function omitDivergence(s: WsSample): WsSample {
  const { divergence: _gone, ...rest } = s;
  return rest;
}

/** Does this data set send an angle offset or a sample broadening (its own or the shared one)? Then it needs its wavelength. */
export function usesInstrument(m: WsModel, id: SampleId): boolean {
  return (["theta_offset", "sample_broadening"] as const).some((w) => valueOf(m, id, w) !== undefined);
}
