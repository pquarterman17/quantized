// Combine scans: may the inputs of one curve be subtracted from each other and joined? Only numbers of ONE kind can: counts per
// second and counts whose time is not known differ by the time, R and percent by 100, R and counts by the beam. R and percent are
// brought together; everything else is refused by name, unless the scale is fitted, or typed as
// another number than 1, because that takes the difference up. Pure.

import type { CombineCurve, CombineWireScan } from "./api/combineScans";
import { intensityUnit } from "./intensityUnit";

/** What this needs of how a column is read (lib/transformCombine.ts `Reading`). */
interface Read {
  yUnit: "counts" | "rate";
  out: string;
}
export interface ReadScan<R extends Read = Read> {
  wire: CombineWireScan;
  read: R;
}

/** Inputs with the same kind can be subtracted and joined at scale 1. */
export function kindOf(r: Read): string {
  if (r.out === "counts/s") return "rate";
  const u = intensityUnit(r.out);
  if (r.yUnit === "counts") return `counts ${u.factor}`;
  if (u.kind === "percent") return "percent";
  return u.kind === "relative" || u.kind === "blank" ? "relative" : `other ${r.out.trim().toLowerCase()}`;
}

function words(r: Read): string {
  const kind = kindOf(r);
  if (kind === "rate") return "counts per second";
  if (r.yUnit === "counts") return `${r.out.trim() || "counts"} with no count time`;
  if (kind === "percent") return "percent";
  return kind === "relative" ? "R (divided by the beam)" : `"${r.out.trim()}"`;
}

function remedy(a: ReadScan, b: ReadScan): string {
  const open = [a, b].find((s) => s.read.yUnit === "counts" && kindOf(s.read) !== "rate");
  return open ? `Type the count time of ${open.wire.name}.` : "Correct the unit of one of them in its sheet.";
}

type Fraction = "percent" | "relative";
const fraction = (r: Read): Fraction | null => {
  const k = kindOf(r);
  return k === "percent" || k === "relative" ? k : null;
};
const typedScale = (s: ReadScan): boolean => s.wire.scale != null && s.wire.scale !== 1;

/** `s` in the other of percent and R, with the unit text `out`. */
function converted<R extends Read>(s: ReadScan<R>, to: Fraction, out: string): ReadScan<R> {
  const f = to === "percent" ? 100 : 0.01;
  return { read: { ...s.read, out }, wire: { ...s.wire, y: s.wire.y.map((v) => v * f), err: s.wire.err?.map((v) => v * f) ?? null } };
}

export interface Matched<R extends Read> {
  scans: ReadScan<R>[];
  /** One per background and unit it is needed in; the scans' `bg` point into this list. */
  backgrounds: ReadScan<R>[];
  /** What each scan was multiplied by (1 = as in the sheet). */
  factor: number[];
  notes: string[];
}

/** The inputs of one curve with percent and R brought together. A scan is converted to the unit of the first percent or R scan, but
 *  a scale the user typed (other than 1) is meant for the numbers of the sheet, so that scan stays as it is and the scale takes the
 *  difference up. A background is brought to the unit of the scan it is taken from, unless the typed background factor is the
 *  conversion itself. Throws when a scan's background is of another kind than the scan. */
export function matchUnits<R extends Read>(all: readonly ReadScan<R>[], nScans: number, bgFactor: number): Matched<R> {
  const own = all.slice(0, nScans);
  const notes: string[] = [];
  const say = (s: ReadScan, to: ReadScan): number => notes.push(`${s.wire.name} is in ${words(s.read)} and was brought to ${words(to.read)}, as ${to.wire.name} is.`);
  const lead = own.find((s) => fraction(s.read) && !typedScale(s)) ?? own.find((s) => fraction(s.read));
  const to = lead ? fraction(lead.read) : null;
  const factor = own.map(() => 1);
  const scans = own.map((s, i) => {
    if (!lead || !to || !fraction(s.read) || fraction(s.read) === to || typedScale(s)) return s;
    factor[i] = to === "percent" ? 100 : 0.01;
    say(s, lead);
    return converted(s, to, lead.read.out);
  });
  const backgrounds: ReadScan<R>[] = [];
  const place = new Map<string, number>();
  const put = (key: string, make: () => ReadScan<R>): number => {
    const at = place.get(key) ?? backgrounds.push(make()) - 1;
    place.set(key, at);
    return at;
  };
  const taken = scans.map((scan) => {
    const bg = (scan.wire.bg ?? []).flatMap((k) => {
      const b = all[nScans + k];
      if (!b) return [];
      if (kindOf(b.read) === kindOf(scan.read)) return [put(`${k}`, () => b)];
      const want = fraction(scan.read);
      if (!want || !fraction(b.read))
        throw new Error(`${b.wire.name} is in ${words(b.read)} and ${scan.wire.name} is in ${words(scan.read)}, so it cannot be subtracted. ${remedy(b, scan)}`);
      const f = want === "percent" ? 100 : 0.01;
      // Nearer to the conversion than to 1: the user typed the factor to bring the units together.
      if (bgFactor > 0 && Math.abs(Math.log(bgFactor / f)) < Math.abs(Math.log(bgFactor))) {
        notes.push(`${b.wire.name} is in ${words(b.read)} and ${scan.wire.name} is in ${words(scan.read)}. The background factor takes up the difference.`);
        return [put(`${k}`, () => b)];
      }
      return [put(`${k} ${want}`, () => {
        say(b, scan);
        return converted(b, want, scan.read.out);
      })];
    });
    return { ...scan, wire: { ...scan.wire, bg } };
  });
  return { scans: taken, backgrounds, factor, notes };
}

/** `curve` with the scale of each converted scan as a factor on the numbers of its SHEET, which is what a typed scale means: a fitted
 *  scale that is kept by hand then gives the same curve. */
export function sheetScales(curve: CombineCurve, factor: readonly number[]): CombineCurve {
  return {
    ...curve,
    scans: curve.scans.map((s, k) => {
      const f = factor[curve.order[k]] ?? 1;
      return f === 1 || s.scaleSource === "typed" || s.scaleSource === "reference" ? s : { ...s, scale: s.scale * f, scaleErr: s.scaleErr * f };
    }),
  };
}

/** The scan whose unit the joined curve is in: the first, or, when they differ in kind, the first of the curve that no typed scale
 *  brought there; and a note per scan of another kind whose scale takes up the difference. Throws when that scale is 1, typed or
 *  left so because the scans share too few points. */
export function joinedUnit(all: readonly ReadScan[], curve: Pick<CombineCurve, "order" | "scans">): { base: number; notes: string[] } {
  if (all.every((s) => kindOf(s.read) === kindOf(all[0].read))) return { base: 0, notes: [] };
  const typed = (k: number): boolean => curve.scans[k]?.scaleSource === "typed" && typedScale(all[curve.order[k]]);
  const base = curve.order.find((_, k) => !typed(k)) ?? curve.order[0];
  const notes: string[] = [];
  curve.order.forEach((i, k) => {
    const [a, b] = [all[base], all[i]];
    if (kindOf(a.read) === kindOf(b.read)) return;
    const [at, to] = [`${b.wire.name} is in ${words(b.read)}`, `${a.wire.name} is in ${words(a.read)}`];
    if (curve.scans[k]?.scaleSource !== "fitted" && !typed(k)) throw new Error(`${at} and ${to}, so they cannot be joined at scale 1. Fit or type its scale. ${remedy(b, a)}`);
    notes.push(`${at} and ${to}. The ${typed(k) ? "typed" : "fitted"} scale takes up the difference.`);
  });
  return { base, notes };
}
