// The ONE reader of each plot object's nested `look` (plan item 56): note, shape, reference line. A look comes from a saved file, a
// template or an import, so it is read key by key: a key that is unknown, of the wrong type or out of range is as if it were absent
// (never a thrown error, never a NaN on the canvas, never a value the export server would refuse), and a look that is not an object
// is none. The drawing, the popup's draft and the export wire all read through these three functions, so they cannot disagree about
// what a damaged look means. Small on purpose: the wire mappers are eager.
import type { Annotation, RefLine, Shape } from "./types";

/** The dash kinds of lines and shapes (the names of `curve-line`'s `dashList.ts`); `lib/shapeStyle.ts` has their lengths. */
export const DASH_KINDS = ["dashed", "dotted", "dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot"] as const;

export type DashKind = (typeof DASH_KINDS)[number];

type Rule = "hex" | "str" | "long" | "true" | readonly [number, number] | readonly string[];
const HEX = /^#[0-9a-f]{6}$/i;

function readLook<T>(raw: unknown, spec: Record<string, Rule>): T | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(spec)) {
    const v = o[k];
    const r = spec[k]!;
    const ok =
      r === "hex" ? typeof v === "string" && HEX.test(v)
      : r === "str" || r === "long" ? typeof v === "string" && v.length > 0 && v.length <= (r === "long" ? 600 : 120)
      : r === "true" ? v === true
      : typeof r[0] === "string" ? (r as readonly string[]).includes(v as string)
      : typeof v === "number" && Number.isFinite(v) && v >= (r as readonly [number, number])[0] && v <= (r as readonly [number, number])[1];
    if (ok) out[k] = v;
  }
  return Object.keys(out).length ? (out as T) : undefined;
}

const NOTE: Record<string, Rule> = { pt: [0.01, 1000], fw: [0.01, 1e6], tp: [0.01, 1000], tk: [0.01, 1000], color: "hex", family: "str", b: "true", i: "true", rot: [-3600, 3600], bw: [0, 50], dx: [-200, 200], dy: [-200, 200], auto: [-1e300, 1e300], rich: "long", pin: "str", pulled: "true" };
const SHAPE: Record<string, Rule> = { hd: ["s", "e", "se"], hl: [0.1, 100], hw: [0.1, 100], ho: "true", hk: ["bar", "sq", "ci", "di"], ds: DASH_KINDS, pin: "str" };
const REF: Record<string, Rule> = { c: "hex", w: [0.1, 50], ds: ["solid", ...DASH_KINDS], o: [0, 1], lp: ["s", "m", "e"], la: ["a", "b"], sv: "true" };

export const readNoteLook = (raw: unknown): Annotation["look"] => {
  const look = readLook<NonNullable<Annotation["look"]>>(raw, NOTE);
  if (look?.rot === 0) delete look.rot; // no rotation is no key
  return look && Object.keys(look).length ? look : undefined;
};
export const readShapeLook = (raw: unknown): Shape["look"] => readLook(raw, SHAPE);
export const readRefLook = (raw: unknown): RefLine["look"] => readLook(raw, REF);
/** A look's keys on the export wire: `map` renames each key that is set (the three wire mappers share this one). */
export function lookWire(look: object | undefined, map: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(map)) if (look && (look as Record<string, unknown>)[k] !== undefined) out[map[k]!] = (look as Record<string, unknown>)[k];
  return out;
}

/** A region shade's opacity: 0 to 1, else absent. */
export const readShadeOpacity = (v: unknown): number | undefined => (typeof v === "number" && v >= 0 && v <= 1 ? v : undefined);
