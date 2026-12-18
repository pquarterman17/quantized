// "Snap to" for a figure's page size: the standard aspect ratios and
// standard journal / slide sizes a user snaps a dragged or typed size back to,
// the ratio read-out ("4:3", else "1.42:1"), and the lock-aspect coupling
// between width and height. Pure (no store, no DOM): the one helper behind the
// Export dialog, Page setup and the Publication preview's Canvas group, which
// all write the same `PageSetup` width / height / unit.

import { fromInches, toInches } from "./pageGeometry";
import { DEFAULT_PAGE_HEIGHT_IN, DEFAULT_PAGE_WIDTH_IN, type PageUnit } from "./pagesetup";

export const GOLDEN = (1 + Math.sqrt(5)) / 2;

export interface RatioOption {
  id: string;
  label: string;
  /** width / height */
  ratio: number;
}

export interface SizeOption {
  id: string;
  label: string;
  widthIn: number;
  /** Absent: the height follows from the chosen ratio. */
  heightIn?: number;
}

export const RATIO_OPTIONS: readonly RatioOption[] = [
  { id: "ratio:1:1", label: "1:1 (square)", ratio: 1 },
  { id: "ratio:4:3", label: "4:3", ratio: 4 / 3 },
  { id: "ratio:3:2", label: "3:2", ratio: 3 / 2 },
  { id: "ratio:16:9", label: "16:9", ratio: 16 / 9 },
  { id: "ratio:golden", label: "Golden (1.618:1)", ratio: GOLDEN },
  { id: "ratio:3:4", label: "3:4 (portrait)", ratio: 3 / 4 },
  { id: "ratio:2:3", label: "2:3 (portrait)", ratio: 2 / 3 },
  { id: "ratio:9:16", label: "9:16 (portrait)", ratio: 9 / 16 },
];

export const SIZE_OPTIONS: readonly SizeOption[] = [
  { id: "size:single", label: "Journal single column (3.5 in / 8.9 cm)", widthIn: 3.5 },
  { id: "size:onehalf", label: "Journal 1.5 column (5.5 in / 14 cm)", widthIn: 5.5 },
  { id: "size:double", label: "Journal double column (7.2 in / 18.3 cm)", widthIn: 7.2 },
  { id: "size:slide", label: "Slide 16:9 (10 x 5.625 in)", widthIn: 10, heightIn: 5.625 },
  { id: "size:default", label: `App default (${DEFAULT_PAGE_WIDTH_IN} x ${DEFAULT_PAGE_HEIGHT_IN} in)`, widthIn: DEFAULT_PAGE_WIDTH_IN, heightIn: DEFAULT_PAGE_HEIGHT_IN },
];

/** The ratio a standard size takes when none was chosen: the app default page's. */
export const DEFAULT_RATIO = DEFAULT_PAGE_WIDTH_IN / DEFAULT_PAGE_HEIGHT_IN;

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** A typed dimension as a positive number, else null (blank / in progress / junk). */
export function positiveDim(v: unknown): number | null {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** width / height, or null for a missing or degenerate side. */
export function sizeRatio(width: number | null, height: number | null): number | null {
  return width && height && width > 0 && height > 0 ? width / height : null;
}

/** The ratio as text: the standard name when it matches one within 1% ("4:3",
 *  "Golden"), else "1.42:1". Null while a side is missing. */
export function ratioLabel(width: number | null, height: number | null): string | null {
  const r = sizeRatio(width, height);
  if (r === null) return null;
  const hit = RATIO_OPTIONS.find((o) => Math.abs(r / o.ratio - 1) <= 0.01);
  if (hit) return hit.id === "ratio:golden" ? "1.618:1 (golden)" : hit.label.replace(/ \(.*\)$/, "");
  return `${r.toFixed(2)}:1`;
}

export interface SnapResult {
  width: number;
  height: number;
  /** The ratio the page now has. */
  ratio: number;
  /** True when the pick chose a ratio (it becomes the "chosen ratio"). */
  setsRatio: boolean;
}

/** The size a "Snap to" pick gives, in `unit`. A ratio keeps the current width
 *  and sets the height; a standard size sets the width (and the height from
 *  `ratio`, the currently chosen ratio, unless the size fixes its own).
 *  `width` null (blank) starts from the default page width. Null for an unknown id. */
export function resolveSnap(
  id: string,
  cur: { width: number | null; unit: PageUnit; ratio: number | null },
): SnapResult | null {
  const ratioOpt = RATIO_OPTIONS.find((o) => o.id === id);
  if (ratioOpt) {
    const width = cur.width ?? r3(fromInches(DEFAULT_PAGE_WIDTH_IN, cur.unit));
    return { width, height: r3(width / ratioOpt.ratio), ratio: ratioOpt.ratio, setsRatio: true };
  }
  const size = SIZE_OPTIONS.find((o) => o.id === id);
  if (!size) return null;
  const width = r3(fromInches(size.widthIn, cur.unit));
  if (size.heightIn !== undefined) {
    const height = r3(fromInches(size.heightIn, cur.unit));
    return { width, height, ratio: size.widthIn / size.heightIn, setsRatio: false };
  }
  const ratio = cur.ratio ?? DEFAULT_RATIO;
  return { width, height: r3(width / ratio), ratio, setsRatio: false };
}

/** The other side after `side` is edited to `value` with the aspect locked at `ratio` (width / height). */
export function lockedCounterpart(side: "width" | "height", value: number, ratio: number): number {
  return r3(side === "width" ? value / ratio : value * ratio);
}

/** The length fields of a page dialog: the page's sides and (Page setup) its margins. */
const LENGTH_KEYS = ["width", "height", "mleft", "mright", "mtop", "mbottom"] as const;

/** Changing the Unit select converts the typed lengths to it (the same physical page), it does not relabel them:
 *  6 x 4 in becomes 15.24 x 10.16 cm. A blank or unreadable field stays as it is; zero is a real margin and converts to 0. */
export function unitChangePatch(
  values: Record<string, number | string | boolean>,
  from: PageUnit,
  to: PageUnit,
): Record<string, number | string | boolean> {
  if (from === to) return {};
  const out: Record<string, number | string | boolean> = {};
  for (const key of LENGTH_KEYS) {
    const v = values[key];
    if (v === undefined || v === "" || typeof v === "boolean") continue;
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) out[key] = r3(fromInches(toInches(n, from), to));
  }
  return out;
}
