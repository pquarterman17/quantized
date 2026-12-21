// Reflectivity fit — a mixture of two stacks that do not interfere (calc/refl_mixture.py).
// Pure: no React, no store. The second stack is a second list of layers; its
// parameters go to the server as `B.L{i}.{field}` and the share of the area it covers
// as `mix.fraction`. The substrate (and the incident medium) of the second stack are
// tied to the first stack's by default, so the two share them until the user unties.

import type { SldPreset } from "../../../lib/types";
import {
  layerFields,
  paramName,
  parseParamName,
  resolveLayer,
  row,
  setLayerParam,
  type FitParamRow,
  type ParamSettings,
} from "./reflFitModel";
import type { ModelLayer, Radiation } from "./useReflectivity";

export const SECOND = "B.";
export const FRACTION = "mix.fraction";
export type MixtureStart = "bare" | "copy";

export interface MixtureModel {
  layers: ModelLayer[];
  fraction: number;
  overrides: Record<string, Partial<ParamSettings>>;
}

export const isMixtureName = (name: string): boolean => name === FRACTION || name.startsWith(SECOND);

/** The second stack's starting layers: bare incident medium and substrate, or a copy of the first stack. */
export function startLayers(first: ModelLayer[], how: MixtureStart): ModelLayer[] {
  if (how === "copy" || first.length < 3) return first.map((l) => ({ ...l, graded: undefined }));
  return [first[0], first[first.length - 1]].map((l) => ({ ...l }));
}

/** The default tie of a second-stack parameter: its substrate and incident medium follow the first stack's. */
function defaultTie(layer: number, n: number, field: string, firstCount: number): string {
  if (layer === 0 && field === "sld") return paramName(0, "sld");
  if (layer === n - 1 && (field === "sld" || field === "roughness")) return paramName(firstCount - 1, field);
  return "";
}

/** The rows the second stack and its fraction add to the parameter table. */
export function mixtureRows(
  m: MixtureModel,
  firstCount: number,
  presets: SldPreset[],
  radiation: Radiation,
  withMsld: boolean,
): FitParamRow[] {
  const rows: FitParamRow[] = [];
  const n = m.layers.length;
  m.layers.forEach((l, i) => {
    const r = resolveLayer(l, presets, radiation);
    for (const f of layerFields(i, n, withMsld)) {
      const name = SECOND + paramName(i, f);
      const over = m.overrides[name];
      const tie = over?.tie ?? defaultTie(i, n, f, firstCount);
      rows.push({ ...row(name, i, f, r[f], { ...over, tie }), name });
    }
  });
  const own = m.overrides[FRACTION];
  const frac = row(FRACTION, null, "scale", m.fraction, { vary: true, min: 0, max: 1, ...own });
  rows.push({ ...frac, name: FRACTION, min: own?.min ?? 0, max: own?.max ?? 1 });
  return rows;
}

/** A tied row shows its target's value (the server uses the target's). */
export function followTies(rows: FitParamRow[]): FitParamRow[] {
  const by = new Map(rows.map((r) => [r.name, r]));
  return rows.map((r) => {
    let t = r;
    for (let k = 0; t.tie && k < 20; k++) t = by.get(t.tie) ?? t;
    return t === r ? r : { ...r, value: t.value };
  });
}

/** Set one second-stack parameter's value in its layers (`B.L1.thickness`), or null for a name it does not own. */
export function setSecondValue(
  m: MixtureModel,
  presets: SldPreset[],
  radiation: Radiation,
  name: string,
  value: number,
): MixtureModel | null {
  if (name === FRACTION) return { ...m, fraction: Math.min(1, Math.max(0, value)) };
  if (!name.startsWith(SECOND) || !parseParamName(name.slice(SECOND.length))) return null;
  return { ...m, layers: setLayerParam(m.layers, presets, radiation, name.slice(SECOND.length), value) };
}

/** Fitted values written back into the second stack and the fraction. */
export function applySecond(
  m: MixtureModel,
  presets: SldPreset[],
  radiation: Radiation,
  params: { name: string; value: number }[],
): MixtureModel {
  let out = m;
  for (const p of params) out = setSecondValue(out, presets, radiation, p.name, p.value) ?? out;
  return out;
}
