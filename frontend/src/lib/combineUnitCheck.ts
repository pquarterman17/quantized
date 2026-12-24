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

/** Percent and R mixed: every input in the unit of the first one. */
export function sameFraction<R extends Read>(all: readonly ReadScan<R>[]): ReadScan<R>[] {
  const first = kindOf(all[0].read);
  const other = first === "percent" ? "relative" : first === "relative" ? "percent" : "";
  const f = first === "percent" ? 100 : 0.01;
  return all.map((s) =>
    kindOf(s.read) !== other ? s : {
      read: { ...s.read, out: all[0].read.out },
      wire: { ...s.wire, y: s.wire.y.map((v) => v * f), err: s.wire.err?.map((v) => v * f) ?? null },
    });
}

/** Throws when a scan's own background is of another kind than the scan. */
export function checkBackgrounds(all: readonly ReadScan[], nScans: number): void {
  for (const scan of all.slice(0, nScans))
    for (const k of scan.wire.bg ?? []) {
      const bg = all[nScans + k];
      if (bg && kindOf(bg.read) !== kindOf(scan.read))
        throw new Error(`${bg.wire.name} is in ${words(bg.read)} and ${scan.wire.name} is in ${words(scan.read)}, so it cannot be subtracted. ${remedy(bg, scan)}`);
    }
}

/** The scan whose unit the joined curve is in: the first, or, when they differ in kind, the first of the curve that no typed scale
 *  brought there; and a note per scan of another kind whose scale takes up the difference. Throws when that scale is 1, typed or
 *  left so because the scans share too few points. */
export function joinedUnit(all: readonly ReadScan[], curve: Pick<CombineCurve, "order" | "scans">): { base: number; notes: string[] } {
  if (all.every((s) => kindOf(s.read) === kindOf(all[0].read))) return { base: 0, notes: [] };
  const typed = (k: number): boolean => curve.scans[k]?.scaleSource === "typed" && all[curve.order[k]].wire.scale !== 1;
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
