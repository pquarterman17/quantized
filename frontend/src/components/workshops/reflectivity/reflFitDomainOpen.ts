// Reflectivity fit record: opening a stored second stack that is a magnetic domain.
//
// Since PR 1982 the workspace wrote `mixture.domain` with one angle per layer of the second stack. The domain is now the
// first stack's magnetisation scaled and turned as a whole (lib/reflWsDomain.ts): one factor, one angle. A stored domain
// is opened without changing a number it gave:
//   - every magnetic layer of the second stack at the same angle A: factor 1 and A, or, for an A beyond 90 degrees, factor
//     -1 and A - 180 (the moment reversed: cos and |sin| of the angle are what the intensities see, so they are the same);
//   - otherwise it opens as an ordinary second stack with the ties it had, and a one-sentence note says so.
// A record written with the factor and angle (`moment`) is read as it is. Pure.

import type { WsConstraint, WsLayer, WsMixture, WsMoment, WsParam } from "../../../lib/reflWsModel";
import { MOMENT_RANGE } from "../../../lib/reflWsDomain";

const ORDINARY_NOTE = "Each layer of this second domain turned by its own angle, so it opens as an ordinary second stack.";
const clamp = (x: number, [lo, hi]: readonly [number, number]): number => Math.min(hi, Math.max(lo, x));

/** The factor and angle that give the same intensities as a moment of the first stack's layer at `angle` degrees: the angle
 *  is brought into -180..180, and one beyond 90 degrees becomes the reversed moment at that angle minus 180. */
export function momentOfAngle(angle: number): { scale: number; angle: number } {
  const a = ((((angle + 180) % 360) + 360) % 360) - 180;
  if (a > 90) return { scale: -1, angle: a - 180 };
  if (a < -90) return { scale: -1, angle: a + 180 };
  return { scale: 1, angle: a };
}

const fixedParam = (value: number, lo: number, hi: number): WsParam => ({ value, vary: false, min: lo, max: hi });

/** The moment a per-layer-angle domain stands for, or null when its magnetic layers do not share one angle. */
export function momentOfLayers(second: readonly WsLayer[]): WsMoment | null {
  const magnetic = second.filter((l, i) => i > 0 && i < second.length - 1 && l.msld.value !== 0);
  if (magnetic.length === 0) return { scale: fixedParam(1, -1, 1), angle: fixedParam(90, 0, 90) };
  const first = momentOfAngle(magnetic[0].mangle.value);
  const turn = (x: number): number => Math.abs((((x - magnetic[0].mangle.value) % 360) + 540) % 360 - 180);
  const same = magnetic.every((l) => turn(l.mangle.value) < 1e-9);
  if (!same) return null;
  const [lo, hi] = first.angle < 0 ? [-90, 0] : [0, 90];
  const own = magnetic[0].mangle;
  // One free angle stays free (when it can: the factor is +1 and its bounds hold the value); several were separate numbers.
  const keeps = magnetic.length === 1 && own.vary && first.scale === 1 && (own.min ?? lo) <= first.angle && first.angle <= (own.max ?? hi);
  const angle: WsParam = keeps
    ? { value: first.angle, vary: true, min: clamp(own.min ?? lo, MOMENT_RANGE.angle), max: clamp(own.max ?? hi, MOMENT_RANGE.angle) }
    : fixedParam(first.angle, lo, hi);
  return { scale: fixedParam(first.scale, -1, 1), angle };
}

/** A stored domain's mixture, with its moment (read, or worked out from the per-layer angles), or the ordinary second
 *  stack it falls back to (`note` says so) with its ties renamed so they stay with it. */
export function openDomain(base: Omit<WsMixture, "domain" | "moment" | "note">, stored: WsMoment | null): { mixture: WsMixture; ordinary: boolean } {
  const moment = stored ?? momentOfLayers(base.layers);
  if (moment) return { mixture: { ...base, domain: true, moment }, ordinary: false };
  return { mixture: { ...base, note: ORDINARY_NOTE }, ordinary: true };
}

/** The ties a domain made, kept as the ordinary second stack's own (a domain's ties are hidden from the user and re-made). */
export const keepDomainTies = (cs: readonly WsConstraint[]): WsConstraint[] => cs.map((c) => (c.id.startsWith("dom-tie-") ? { ...c, id: `mix-tie-${c.id.slice("dom-tie-".length)}` } : c));
