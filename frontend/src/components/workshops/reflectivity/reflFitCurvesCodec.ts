// Reflectivity fit record: reading the stored curves back (split from
// reflFitRecord.ts to keep it under the module ceiling). A bad curve costs the
// record its curves, never the record itself.

import type { SavedChannelCurve, SavedCurves, SavedMagneticProfile } from "./reflFitRecord";
import { Bad, isObj, list, need, num, numOrNull, str } from "./reflFitCodec";

const spinOf = (v: unknown): "+" | "-" | "+-" | "-+" | null => (v === "+" || v === "-" || v === "+-" || v === "-+" ? v : null);
export const nums = (v: unknown): number[] => list(v, (x) => need(num(x), "number"));
const gappy = (v: unknown): (number | null)[] => list(v, (x) => numOrNull(x) ?? null);

function optional<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (e) {
    if (e instanceof Bad) return undefined;
    throw e;
  }
}

function sized<T extends { total: number }>(curve: T, lengths: number[]): T {
  if (lengths.some((n) => n !== lengths[0])) throw new Bad("curve lengths");
  if (!Number.isInteger(curve.total) || curve.total < lengths[0]) curve.total = lengths[0];
  return curve;
}

function magneticOf(v: unknown): { magnetic?: SavedMagneticProfile[] } {
  if (v === undefined) return {};
  const magnetic = list(v, (m) => {
    if (!isObj(m)) throw new Bad("magnetic");
    const out: SavedMagneticProfile = { ...(str(m.set) ? { set: str(m.set) as string } : {}), ...(str(m.stack) ? { stack: str(m.stack) as string } : {}), z: nums(m.z), nuclear: gappy(m.nuclear), magnetic: gappy(m.magnetic), angle: gappy(m.angle), total: num(m.total) ?? 0 };
    return sized(out, [out.z.length, out.nuclear.length, out.magnetic.length, out.angle.length]);
  });
  return magnetic.length ? { magnetic } : {};
}

/** Stored curves, or undefined when absent or unusable: a bad curve costs the
 *  record its curves, never the record itself. */
export function decodeCurves(v: unknown): SavedCurves | undefined {
  if (!isObj(v)) return undefined;
  try {
    return {
      ...(v.frame === "substrate" ? { frame: "substrate" as const } : {}),
      channels: list(v.channels, (c) => {
        if (!isObj(c)) throw new Bad("curve");
        const out: SavedChannelCurve = { label: str(c.label) ?? "", spin: spinOf(c.spin), q: nums(c.q), r: nums(c.r), model: gappy(c.model), total: num(c.total) ?? 0, ...(str(c.set) ? { set: str(c.set) as string } : {}) };
        // A bad residual array costs the curve its residuals only.
        const residual = optional(() => gappy(c.residual));
        if (residual?.length === out.q.length) out.residual = residual;
        const dr = optional(() => gappy(c.dr));
        if (dr?.length === out.q.length) out.dr = dr;
        return sized(out, [out.q.length, out.r.length, out.model.length]);
      }),
      sld: list(v.sld, (p) => {
        if (!isObj(p)) throw new Bad("sld");
        const out = { spin: spinOf(p.spin), ...(str(p.stack) ? { stack: str(p.stack) as string } : {}), ...(str(p.set) ? { set: str(p.set) as string } : {}), z: nums(p.z), sld: gappy(p.sld), total: num(p.total) ?? 0 };
        return sized(out, [out.z.length, out.sld.length]);
      }),
      ...magneticOf(v.magnetic),
    };
  } catch (e) {
    if (e instanceof Bad) return undefined;
    throw e;
  }
}

