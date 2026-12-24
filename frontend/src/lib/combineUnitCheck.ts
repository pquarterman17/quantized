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
  /** As it was before percent and R were brought together. */
  sheet?: { read: R; scale: number | null };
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
/** What brings numbers of one of percent and R to the other. */
const toFraction = (to: Fraction): number => (to === "percent" ? 100 : 0.01);
const otherOf = (f: Fraction): Fraction => (f === "percent" ? "relative" : "percent");
/** A typed factor that is itself the conversion `f`: nearer to it than to 1. */
const isConversion = (typed: number | null, f: number): boolean => typed !== null && typed > 0 && Math.abs(Math.log(typed / f)) < Math.abs(Math.log(typed));

export interface Matched<R extends Read> {
  scans: ReadScan<R>[];
  /** One per background and factor it is needed with; the scans' `bg` point into this list. */
  backgrounds: ReadScan<R>[];
  notes: string[];
}

/** The inputs of one curve with percent and R brought together: every scan in the unit of the first percent or R scan, every
 *  background in the unit of the scan it is taken from. A scale and the background factor go on top of that, the same for each
 *  column of a scan. In settings recorded `before` the units were converted here, a typed 100 or 0.01 had to be the conversion
 *  itself: there it is used once, not on top. Throws when a scan's background is of another kind than the scan. */
export function matchUnits<R extends Read>(all: readonly ReadScan<R>[], nScans: number, bgFactor: number, before = false): Matched<R> {
  const own = all.slice(0, nScans);
  const notes: string[] = [];
  /** The scan's typed scale brings it from its own unit to the other one, and there is a scan in that one. */
  const byScale = own.map((s) => {
    const f = fraction(s.read);
    return before && !!f && isConversion(s.wire.scale ?? null, toFraction(otherOf(f))) && own.some((o) => fraction(o.read) === otherOf(f));
  });
  const lead = own.find((s, i) => fraction(s.read) && !byScale[i]) ?? own.find((s) => fraction(s.read));
  const to = lead ? fraction(lead.read) : null;
  const factor = own.map((s) => (to && fraction(s.read) === otherOf(to) ? toFraction(to) : 1));
  const multiplied = (s: ReadScan<R>, f: number, out: string): ReadScan<R> =>
    f === 1 ? { ...s, read: { ...s.read, out } } : { read: { ...s.read, out }, wire: { ...s.wire, y: s.wire.y.map((v) => v * f), err: s.wire.err?.map((v) => v * f) ?? null } };

  const backgrounds: ReadScan<R>[] = [];
  const place = new Map<string, number>();
  const scans = own.map((s, i) => {
    let scan: ReadScan<R> = s;
    if (factor[i] !== 1) {
      scan = multiplied(s, factor[i], lead!.read.out);
      const units = `${s.wire.name} is in ${words(s.read)}`;
      if (byScale[i]) {
        scan.wire.scale = s.wire.scale! / factor[i];
        notes.push(`${units} and ${lead!.wire.name} is in ${words(lead!.read)}. The typed scale takes up the difference.`);
      } else notes.push(`${units} and was brought to ${words(lead!.read)}, as ${lead!.wire.name} is.`);
    }
    // The background against the scan as both stand in their sheets; what is done to the scan is done to it too.
    const bg = (s.wire.bg ?? []).flatMap((k) => {
      const b = all[nScans + k];
      if (!b) return [];
      let f = 1;
      if (kindOf(b.read) !== kindOf(s.read)) {
        const want = fraction(s.read);
        const units = `${b.wire.name} is in ${words(b.read)} and ${s.wire.name} is in ${words(s.read)}`;
        if (!want || !fraction(b.read)) throw new Error(`${units}, so it cannot be subtracted. ${remedy(b, s)}`);
        if (before && isConversion(bgFactor, toFraction(want))) notes.push(`${units}. The background factor takes up the difference.`);
        else {
          f = toFraction(want);
          if (factor[i] === 1) notes.push(`${units}. The background was converted.`);
        }
      }
      const total = f * factor[i] === 1 || Math.abs(f * factor[i] - 1) < 1e-9 ? 1 : f * factor[i];
      const key = `${k} ${total} ${scan.read.out}`;
      const at = place.get(key) ?? backgrounds.push(multiplied(b, total, scan.read.out)) - 1;
      place.set(key, at);
      return [at];
    });
    return { ...scan, wire: { ...scan.wire, bg }, sheet: { read: s.read, scale: s.wire.scale ?? null } };
  });
  return { scans, backgrounds, notes };
}

const typedScale = (s: ReadScan): boolean => { const v = s.sheet ? s.sheet.scale : s.wire.scale; return v != null && v !== 1; };
const inSheet = (s: ReadScan): string => words(s.sheet?.read ?? s.read);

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
    const [at, to] = [`${b.wire.name} is in ${inSheet(b)}`, `${a.wire.name} is in ${inSheet(a)}`];
    if (curve.scans[k]?.scaleSource !== "fitted" && !typed(k)) throw new Error(`${at} and ${to}, so they cannot be joined at scale 1. Fit or type its scale. ${remedy(b, a)}`);
    notes.push(`${at} and ${to}. The ${typed(k) ? "typed" : "fitted"} scale takes up the difference.`);
  });
  return { base, notes };
}
