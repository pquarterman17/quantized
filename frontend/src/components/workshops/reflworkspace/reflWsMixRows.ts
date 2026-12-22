// Reflectometry workspace: the request rows of a second domain's values a data set has of its own (`S2.mix.fraction` ...). Pure.

import { MIX_FIELDS, MIX_WIRE } from "../../../lib/reflWsMixSets";
import type { MixField, WsModel, WsParam } from "../../../lib/reflWsModel";
import type { WireParam } from "./reflWsCompile";

const LIMITS: Record<MixField, [number, number]> = { fraction: [0, 1], moment_scale: [-1, 1], moment_angle: [-90, 90] };

const rowOf = (name: string, f: MixField, p: WsParam): WireParam => ({ name, value: p.value, vary: p.vary, min: p.min ?? LIMITS[f][0], max: p.max ?? LIMITS[f][1], tie: null });

/** The rows of the data sets (in use) that have their own share or moment. The moment is only sent for a magnetic domain. */
export function ownMixRows(m: WsModel, used: ReadonlySet<string>, withMsld: boolean): WireParam[] {
  if (!m.mixture) return [];
  const out: WireParam[] = [];
  for (const s of m.samples) {
    if (s.id === "S1" || !used.has(s.id)) continue;
    for (const f of MIX_FIELDS) {
      const p = s.mix?.[f];
      if (!p) continue;
      if (f !== "fraction" && !(m.mixture.domain && withMsld)) continue;
      out.push(rowOf(`${s.id}.${MIX_WIRE[f]}`, f, p));
    }
  }
  return out;
}
