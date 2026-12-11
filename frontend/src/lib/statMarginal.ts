// The marginal plot's wire types and vertices (plan item 20): a scatter with the
// distribution of each axis along its top and right. The numbers come from
// `POST /api/statplots/marginal`; `marginalGeometry` only turns them into the
// vertices `calc/statplots_marginal.py` builds for the matplotlib export. Both
// are pinned to `tests/fixtures/wire/stat_marginal.json` and, for the opt-in
// encodings, `stat_dist2_options.json` (`Stage/statDist2Parity.test.ts`,
// `Stage/statDist2Options.test.ts`, `tests/test_stat_dist2*.py`).
//
// Strip coordinates: ALONG a strip the axis is data units; ACROSS it 0..1 from
// the edge touching the scatter outward. Lazy only (the Stat Stage).
//
// Opt-in encodings (see the module docstring of `calc/statplots_marginal.py`):
// a GROUP split (one distribution per group in each strip: shared histogram edges
// and peak, a box or rug in the group's slot of the cross axis), a COLOUR column
// (the screen's viridis gradient over the kept rows' range) and a SIZE column
// (`lib/sizescatter`'s linear diameter). Without them nothing below changes.
// A TEXT-CODED colour or size column (`color_levels` / `size_levels`) is categorical instead: its
// values are level ids, level i is series-palette entry i (colour) or the i-th of n even marker
// sizes (size), and the key names the levels. Never a gradient over codes.

import { colormap, normalize } from "./colormap";
import { kdePeak, kdePolygon } from "./statMarginalKde";
import { DEFAULT_SIZE_RANGE, sizeDiameter, type SizeKey } from "./sizescatter";

export type MarginalKind = "histogram" | "box" | "rug" | "density" | "violin";

/** The strips' share of the plot area (each way) and the gap, as in the export. */
export const MARGINAL_RATIO = 0.2;
export const MARGINAL_GAP = 0.02;
export const MARGINAL_HIST_PEAK = 0.9;
export const MARGINAL_BOX_BAND: [number, number] = [0.25, 0.75];
const RUG_BAND = [0, 0.5] as const;
/** Group names the corner key lists before "+ n more". */
export const MARGINAL_KEY_GROUPS = 5;

export interface MarginalDistribution {
  edges?: number[];
  counts?: number[];
  q1?: number;
  median?: number;
  q3?: number;
  whislo?: number;
  whishi?: number;
  fliers?: number[];
  /** A histogram on an explicit bin start inside the data: how many values lie below the first edge and are not binned. */
  below_start?: number;
}
/** The opt-in encodings the route takes, one value per (x, y) row. */
export interface MarginalEncodings {
  group?: number[];
  group_labels?: string[];
  color?: number[];
  color_label?: string;
  size?: number[];
  size_label?: string;
  /** A text-coded colour / size column: `color` / `size` are level ids into these names. */
  color_levels?: string[];
  size_levels?: string[];
  /** Opt-in explicit bin width per axis (`calc/statplots_binwidth`): the histogram strips use it instead of the named rule. */
  bin_x?: { width: number; start?: number };
  bin_y?: { width: number; start?: number };
  /** Opt-in quartile rule of the box strips (`calc/box_rule`); absent = linear quartiles. */
  box_rule?: { quantile: string };
  /** Opt-in: the RIGHT strip's own kind (the request's `kind` is the top strip's); absent = both follow `kind` (F-899). */
  kind_right?: MarginalKind;
}
interface NumericColumn {
  z: number[];
  lo: number;
  hi: number;
  label: string;
  /** Present for a categorical column: `z` are ids into it, `lo`..`hi` the whole level range. */
  levels?: string[];
}
export interface MarginalWire {
  /** The top strip's kind (both strips' when `kind_right` is absent). */
  kind: MarginalKind;
  /** The right strip's kind, present only when it differs from `kind`. */
  kind_right?: MarginalKind;
  n: number;
  x: number[];
  y: number[];
  domain: { x: [number, number]; y: [number, number] };
  marginals: { x: MarginalDistribution; y: MarginalDistribution; groups?: { x: MarginalDistribution[]; y: MarginalDistribution[] } };
  group?: number[];
  n_groups?: number;
  group_labels?: string[];
  color?: NumericColumn;
  size?: NumericColumn;
}
export type MarginalStrip =
  | { kind: "histogram"; bars: [number, number, number][] }
  | { kind: "box"; box: [number, number]; median: number; whiskers: [number, number]; fliers: number[]; band?: [number, number] }
  | { kind: "rug"; ticks: [number, number, number][] }
  | { kind: "density"; polygon: [number, number][] }
  | { kind: "violin"; polygon: [number, number][] }; // `lib/statMarginalKde`: a filled density curve, or one mirrored about the centre line
export interface MarginalKey {
  groups?: { ids: number[]; labels: string[]; more: number };
  color?: { label: string; lo: number; hi: number };
  /** A categorical colour column: the first levels present (palette entry = id) and how many more. */
  color_levels?: { label: string; ids: number[]; labels: string[]; more: number };
  /** A categorical size column also names its marks (`labels`, `more`). */
  size?: { label: string; lo: number; hi: number; marks: [number, number][]; labels?: string[]; more?: number };
}
export interface MarginalGeometry {
  domain: MarginalWire["domain"];
  points: [number, number][];
  /** Ungrouped: one strip per axis. Grouped: `group_strips`, per axis a strip per group (null: no rows). */
  strips?: { x: MarginalStrip; y: MarginalStrip };
  group_strips?: { x: (MarginalStrip | null)[]; y: (MarginalStrip | null)[] };
  point_group?: number[];
  /** A categorical colour column: per point, its level id (palette entry). */
  point_color?: number[];
  /** Per point: its hex fill (colour column) and diameter (size column; px on screen, pt in the export). */
  fills?: string[];
  diameters?: number[];
  key?: MarginalKey;
}

function strip(kind: MarginalKind, m: MarginalDistribution, values: number[], slot = 0, slots = 1, top?: number): MarginalStrip {
  if (kind === "histogram") {
    const counts = m.counts!;
    const peak = (top ?? Math.max(...counts)) || 1;
    return { kind, bars: counts.map((c, i): [number, number, number] => [m.edges![i], m.edges![i + 1], (MARGINAL_HIST_PEAK * c) / peak]) };
  }
  if (kind === "box") {
    const band: [number, number] | undefined =
      slots > 1 ? [(slot + MARGINAL_BOX_BAND[0]) / slots, (slot + MARGINAL_BOX_BAND[1]) / slots] : undefined;
    return { kind, box: [m.q1!, m.q3!], median: m.median!, whiskers: [m.whislo!, m.whishi!], fliers: m.fliers ?? [], ...(band ? { band } : {}) };
  }
  if (kind === "density" || kind === "violin") return { kind, polygon: kdePolygon(kind, values, slot, slots, top) };
  const [y0, y1] = slots > 1 ? [(slot + RUG_BAND[0]) / slots, (slot + RUG_BAND[1]) / slots] : RUG_BAND;
  return { kind, ticks: values.map((v): [number, number, number] => [v, y0, y1]) };
}

/** The kind of each strip: the top strip's is `kind`, the right strip's `kind_right` when it has its own. */
export const stripKinds = (r: Pick<MarginalWire, "kind" | "kind_right">): { x: MarginalKind; y: MarginalKind } => ({ x: r.kind, y: r.kind_right ?? r.kind });

function groupStrips(r: MarginalWire, axis: "x" | "y"): (MarginalStrip | null)[] {
  const dists = r.marginals.groups![axis];
  const ids = r.group!;
  const n = r.n_groups!;
  const kind = stripKinds(r)[axis];
  const top = kind === "histogram" ? Math.max(0, ...dists.map((d) => (d.counts ? Math.max(...d.counts) : 0)))
    : kind === "density" || kind === "violin" ? Math.max(0, ...Array.from({ length: n }, (_, i) => kdePeak(r[axis].filter((_v, k) => ids[k] === i)))) : undefined;
  return Array.from({ length: n }, (_, i) => {
    const mine = r[axis].filter((_, k) => ids[k] === i);
    return mine.length ? strip(kind, dists[i], mine, i, n, top) : null;
  });
}

const hex = (rgb: number[]) => `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
const sizeKeyOf = (s: NumericColumn): SizeKey => ({ channel: 0, label: s.label, lo: s.lo, hi: s.hi, minPx: DEFAULT_SIZE_RANGE[0], maxPx: DEFAULT_SIZE_RANGE[1] });

export function marginalGeometry(r: MarginalWire): MarginalGeometry {
  const geo: MarginalGeometry = {
    domain: r.domain,
    points: r.x.map((v, i): [number, number] => [v, r.y[i]]),
  };
  const key: MarginalKey = {};
  if (r.group && r.marginals.groups) {
    const present = [...new Set(r.group)].sort((a, b) => a - b);
    geo.point_group = r.group;
    geo.group_strips = { x: groupStrips(r, "x"), y: groupStrips(r, "y") };
    const shown = present.slice(0, MARGINAL_KEY_GROUPS);
    key.groups = { ids: shown, labels: shown.map((i) => r.group_labels![i]), more: Math.max(0, present.length - MARGINAL_KEY_GROUPS) };
  } else {
    const kinds = stripKinds(r);
    geo.strips = { x: strip(kinds.x, r.marginals.x, r.x), y: strip(kinds.y, r.marginals.y, r.y) };
  }
  if (r.color?.levels) {
    const c = r.color;
    const present = [...new Set(c.z)].sort((a, b) => a - b);
    const ids = present.slice(0, MARGINAL_KEY_GROUPS);
    geo.point_color = c.z;
    key.color_levels = { label: c.label, ids, labels: ids.map((i) => c.levels![i]), more: Math.max(0, present.length - ids.length) };
  } else if (r.color) {
    const c = r.color;
    geo.fills = c.z.map((v) => hex(colormap("viridis", normalize(v, c.lo, c.hi, false) ?? 0)));
    key.color = { label: c.label, lo: c.lo, hi: c.hi };
  }
  if (r.size) {
    const s = r.size;
    const k = sizeKeyOf(s);
    geo.diameters = s.z.map((v) => sizeDiameter(k, v) ?? 0);
    const present = [...new Set(s.z)].sort((a, b) => a - b).slice(0, MARGINAL_KEY_GROUPS);
    const vals = s.levels ? present : s.hi > s.lo ? [s.lo, (s.lo + s.hi) / 2, s.hi] : [s.lo];
    key.size = { label: s.label, lo: s.lo, hi: s.hi, marks: vals.map((v): [number, number] => [v, sizeDiameter(k, v) as number]) };
    if (s.levels) Object.assign(key.size, { labels: present.map((i) => s.levels![i]), more: Math.max(0, new Set(s.z).size - present.length) });
  }
  if (Object.keys(key).length) geo.key = key;
  return geo;
}
