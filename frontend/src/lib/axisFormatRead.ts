// The reader of a stored axis format, apart from `lib/axisFormat.ts` because only modules that load on demand
// (workspace, template and recipe reading) call it: there it would be part of the start download (bundle budget).

import { MAX_CUSTOM_TICKS, normalizeBreaks, type AxisFormat, type AxisGrid, type CustomTicks, type TopAxis } from "./axisFormat";

/** Longest tick-label prefix / suffix. */
export const MAX_AFFIX = 12;
/** An affix as drawn: backslashes dropped (export would read one before a "$" as mathtext), at most
 *  MAX_AFFIX characters, cut on whole characters (a surrogate pair is never split). */
export const cleanAffix = (v: unknown): string => (typeof v === "string" ? Array.from(v.replace(/\\/g, "")).slice(0, MAX_AFFIX).join("") : "");

/** `raw` as valid custom ticks -- finite, distinct positions (at most
 *  `MAX_CUSTOM_TICKS`) with labels index-aligned -- or `undefined`. A list
 *  with any invalid entry is refused whole, never repaired: a label that
 *  slid onto its neighbour's position would mislabel the axis. */
export function normalizeCustomTicks(raw: unknown): CustomTicks | undefined {
  const c = raw as Partial<CustomTicks> | null | undefined;
  if (!c || typeof c !== "object" || !Array.isArray(c.at) || c.at.length === 0 || c.at.length > MAX_CUSTOM_TICKS) return undefined;
  if (!c.at.every((v) => typeof v === "number" && Number.isFinite(v)) || new Set(c.at).size !== c.at.length) return undefined;
  const labels = c.labels;
  if (labels !== undefined && (!Array.isArray(labels) || labels.length > c.at.length || !labels.every((l) => typeof l === "string" && l.length <= 100))) return undefined;
  return { at: [...c.at], ...(labels?.some((l) => l.trim()) ? { labels: [...labels] } : {}), ...(c.origin === true ? { origin: true } : {}) };
}

const GRID_DASHES = "dash dot dashdot dashdotdot shortdash shortdot shortdashdot";

/** A grid look's valid keys: `minor` = "" for the major lines, "minor" for the minor ones. */
function gridLook(color: unknown, dash: unknown, width: unknown, minor: "" | "minor"): Record<string, unknown> {
  const k = (n: string): string => (minor ? minor + n[0].toUpperCase() + n.slice(1) : n);
  return {
    ...(typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? { [k("color")]: color } : {}),
    ...(typeof dash === "string" && GRID_DASHES.split(" ").includes(dash) ? { [k("dash")]: dash } : {}),
    ...(typeof width === "number" && width > 0 && width <= 8 ? { [k("width")]: width } : {}),
  };
}

/** `fmt` with only its VALID Axis-dialog extras kept -- a file/template
 *  value is untrusted, and the renderer and export assume these shapes. */
export function sanitizeAxisExtras(fmt: AxisFormat): AxisFormat {
  const { mode, digits, divide, minor, ticks, size, base, rotate, offset, prefix, suffix } = fmt;
  const breaks = normalizeBreaks(fmt.breaks);
  const custom = normalizeCustomTicks(fmt.custom);
  const pos = (v: unknown, max: number): v is number => typeof v === "number" && v > 0 && v <= max;
  const g = fmt.grid as Partial<AxisGrid> | undefined;
  const t = fmt.top as Partial<TopAxis> | undefined;
  const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  return {
    mode,
    digits,
    ...(pos(divide, Infinity) ? { divide } : {}),
    ...(pos(divide, Infinity) && fmt.divideMark === false ? { divideMark: false } : {}),
    ...(Number.isInteger(minor) && pos(minor, 20) ? { minor } : {}),
    ...(ticks === "in" || ticks === "out" || ticks === "both" ? { ticks } : {}),
    ...(pos(size, 72) ? { size } : {}),
    ...(base === "e" || base === "2" ? { base } : {}),
    ...(/^(fraction|percent|probit|logit)$/.test(fmt.prob ?? "") ? { prob: fmt.prob } : {}),
    ...(mode === "fixed" && { ...(fmt.thousands === true && { thousands: true }), ...(fmt.percent === true && { percent: true }), ...(typeof fmt.pattern === "string" && fmt.pattern.length <= 40 && { pattern: fmt.pattern }) }),
    ...(cleanAffix(prefix) ? { prefix: cleanAffix(prefix) } : {}),
    ...(cleanAffix(suffix) ? { suffix: cleanAffix(suffix) } : {}),
    ...(custom ? { custom } : {}),
    ...(fin(fmt.cross) ? { cross: fmt.cross } : {}),
    ...(breaks ? { breaks } : {}),
    ...(fmt.breakLook && typeof fmt.breakLook === "object" ? { breakLook: fmt.breakLook } : {}),
    ...(fin(fmt.recipOffset) ? { recipOffset: fmt.recipOffset } : {}),
    ...(fmt.category === true && { category: true }),
    ...(typeof fmt.labelFrom === "string" && fmt.labelFrom && fmt.labelFrom.length <= 100 && { labelFrom: fmt.labelFrom }),
    ...(fmt.reverse === true ? { reverse: true } : {}),
    ...(fmt.equal === true ? { equal: true } : {}),
    ...(fmt.includeZero === false ? { includeZero: false as const } : {}),
    ...(fin(fmt.anchor) ? { anchor: fmt.anchor } : {}),
    ...(fin(rotate) && rotate !== 0 && Math.abs(rotate) <= 90 ? { rotate } : {}),
    ...(pos(offset, 72) ? { offset } : {}),
    ...(g && typeof g === "object" ? { grid: {
      major: g.major === true,
      minor: g.minor === true,
      ...gridLook(g.color, g.dash, g.width, ""),
      ...gridLook(g.minorColor, g.minorDash, g.minorWidth, "minor"),
    } } : {}),
    ...(fmt.lines && typeof fmt.lines === "object" ? { lines: fmt.lines } : {}), // validated where it is read (lib/axisLines.ts)
    ...(t && (t.kind === "reciprocal" || t.kind === "dspacing" || t.kind === "linear" || t.kind === "expr") ? { top: {
      kind: t.kind,
      ...(t.kind === "expr" && typeof t.expr === "string" && t.expr.trim() ? { expr: t.expr.slice(0, 200) } : {}),
      ...(fin(t.factor) && t.factor !== 0 ? { factor: t.factor } : {}),
      ...(fin(t.shift) ? { shift: t.shift } : {}),
      ...(t.kind === "linear" && fin(t.rangeFrom) && fin(t.rangeTo) && t.rangeFrom !== t.rangeTo ? { rangeFrom: t.rangeFrom, rangeTo: t.rangeTo } : {}),
      ...(pos(t.wavelength, 100) ? { wavelength: t.wavelength } : {}),
      ...(typeof t.title === "string" && t.title ? { title: t.title.slice(0, 200) } : {}),
      ...(t.kind === "linear" && t.own === true ? { own: true } : {}),
      ...(t.log === true ? { log: true } : {}),
      ...(pos(t.step, Infinity) ? { step: t.step } : {}),
      ...(Number.isInteger(t.digits) && pos(t.digits === 0 ? 1 : t.digits, 12) ? { digits: t.digits } : {}),
      ...(typeof t.color === "string" && /^#[0-9a-f]{6}$/i.test(t.color) ? { color: t.color.toLowerCase() } : {}),
    } } : {}),
  };
}
