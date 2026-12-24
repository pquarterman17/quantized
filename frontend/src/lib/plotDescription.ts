// The canvas plot's text alternative (WCAG 1.1.1): what is drawn, over which
// ranges, and where the numbers can be read.
import type { PlotPayload } from "./plotdata";

/** Series listed by name before the rest are only counted. */
const MAX_LISTED = 6;

/** How a range's ends read: numbers, or the date / time-of-day of its axis. */
type Kind = boolean | "clock" | "date" | undefined;

/** Both ends, at 4 significant digits or as many more as tell them apart. */
function numberEnds(lo: number, hi: number): [string, string] {
  for (let p = 4; p < 17; p++) {
    const a = String(Number(lo.toPrecision(p)));
    const b = String(Number(hi.toPrecision(p)));
    if (lo === hi || a !== b) return [a, b];
  }
  return [String(lo), String(hi)];
}

/** Epoch seconds (UTC) as a date, with the time when either end has one; or
 *  seconds since midnight as a clock. Null when that cannot tell the ends
 *  apart (under a millisecond, a clock that wrapped, not a representable date). */
function timeEnds(lo: number, hi: number, kind: true | "clock" | "date"): [string, string] | null {
  const iso = (v: number) => (Math.abs(v) > 8.64e12 ? "" : new Date(v * 1000).toISOString());
  const days = kind !== "clock" && lo % 86400 === 0 && hi % 86400 === 0;
  const text = (v: number): string => {
    if (kind === "clock") return v >= 0 && v < 86400 ? iso(v).slice(11, 23).replace(".000", "") : "";
    return days ? iso(v).slice(0, 10) : iso(v).slice(0, 23).replace("T", " ").replace(".000", "");
  };
  const a = text(lo);
  const b = text(hi);
  return a && b && (lo === hi || a !== b) ? [a, b] : null;
}

/** "lo to hi", with `unit` unless the ends read as dates or times. */
function range(values: ArrayLike<number | null | undefined>, kind?: Kind, unit = ""): string {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (lo > hi) return "no values";
  const time = kind ? timeEnds(lo, hi, kind) : null;
  if (time) return `${time[0]} to ${time[1]}${kind === true ? " UTC" : ""}`;
  const [a, b] = numberEnds(lo, hi);
  return `${a} to ${b}${unit ? ` ${unit}` : ""}`;
}

export function describePlot(payload: PlotPayload | null, hidden?: boolean[]): string {
  if (!payload) return "Nothing is plotted.";
  const [x = [], ...ys] = payload.data;
  const shown = payload.series.flatMap((s, i) => {
    if (s.muted || hidden?.[i] || !ys[i]) return [];
    // `axis` is 0-based; `yTimes` counts from Y2 = 2 (lib/plotXTime.ts).
    const kind = s.axis ? payload.yTimes?.[s.axis + 1]?.is : payload.yIsDate;
    return [`${s.label}${s.unit && !kind ? ` (${s.unit})` : ""}, ${range(ys[i]!, kind)}`];
  });
  const more = shown.length > MAX_LISTED ? `; and ${shown.length - MAX_LISTED} more` : "";
  return [
    `${shown.length} series over ${x.length} points.`,
    payload.xCategories ? `X: ${payload.xCategories.length} categories.` : `X from ${range(x, payload.xIsDate, payload.xUnit)}.`,
    shown.length ? `${shown.slice(0, MAX_LISTED).join("; ")}${more}.` : "",
    "The numbers are in the worksheet (command: Show worksheet).",
  ].filter(Boolean).join(" ");
}
