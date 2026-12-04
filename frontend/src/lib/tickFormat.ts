// Shared tick-format vocabulary: the mode option lists and the date-mode
// predicate that every axis tick-format control renders from.
//
// One source of truth on purpose. Two surfaces now edit `AxisFormat` -- the
// Stage's `Inspector/TickFormat.tsx` and the canonical Publication Preview's
// `figurebuilder/TickFormatPanel.tsx` (F2.3e) -- and they must offer the same
// four modes, in the same order, under the same labels, or a figure's ticks
// change meaning depending on which panel the user reached for. The semantics
// of each mode live on `TickMode` in lib/types.ts; this module is only the
// presentation vocabulary.

import { xFlagTime } from "./columnTimeKinds";
import type { ColumnTime } from "./columnTimeKinds";
import type { TickMode } from "./types";

/** The numeric modes, in the order both controls render them. Excludes the
 *  date/time modes, which are X-only and gated on the data (see below). */
export const TICK_MODE_OPTIONS: { value: TickMode; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "fixed", label: "Fixed" },
  { value: "sci", label: "Sci" },
  { value: "eng", label: "Eng" },
];

/** The X-only calendar modes. A date format on a physics axis produces
 *  out-of-range epochs (it used to crash the export), so these are offered
 *  only when the data says the X column IS timestamps -- see `xAxisIsDate`. */
export const TICK_DATE_MODES: ReadonlySet<TickMode> = new Set<TickMode>(["date", "time", "datetime"]);

export function isDateTickMode(mode: TickMode): boolean {
  return TICK_DATE_MODES.has(mode);
}

/** Whether to offer the X axis's date/time modes at all: the parser
 *  recognized the X column as timestamps on import, OR a saved spec already
 *  selected a date mode (so it stays switchable BACK, never stranded). */
export function xAxisIsDate(
  metadata: Record<string, unknown> | undefined,
  currentMode: TickMode,
  xTime?: ColumnTime | null,
): boolean {
  return (xTime ?? xFlagTime(metadata))?.kind === "date" || isDateTickMode(currentMode);
}

/** Whether to offer the explicit "Clock" X mode: the parser read the X
 *  column as a time of day (`metadata.time_is_clock`, Import Wizard), or a
 *  saved spec already selected it (so it stays switchable back). On such an X
 *  `auto` already draws the clock; the explicit choice is the way back after
 *  fixed/sci/eng, which print raw seconds. */
export function xAxisIsClock(
  metadata: Record<string, unknown> | undefined,
  currentMode: TickMode,
  xTime?: ColumnTime | null,
): boolean {
  return (xTime ?? xFlagTime(metadata))?.kind === "time" || currentMode === "clock";
}

export const TICK_CLOCK_OPTION: { value: TickMode; label: string } = { value: "clock", label: "Clock (HH:MM:SS)" };

/** The mode list of an X axis: the four number modes, plus the clock choice
 *  on a time-of-day column. */
export function xTickModeOptions(allowClock: boolean): { value: TickMode; label: string }[] {
  return allowClock ? [...TICK_MODE_OPTIONS, TICK_CLOCK_OPTION] : TICK_MODE_OPTIONS;
}

/** Modes that take a decimal/mantissa digit count: the number modes only. */
export function tickModeHasDigits(mode: TickMode): boolean {
  return mode !== "auto" && mode !== "clock" && !isDateTickMode(mode);
}

/** The date-select's value/label pairs, including the "not a date" option
 *  that maps back to `auto`. */
export const TICK_DATE_OPTIONS: { value: string; label: string }[] = [
  // `auto` on a date column draws date + time (`axisFormat.dateAwareXFmt`).
  { value: "numeric", label: "Auto (date + time)" },
  { value: "date", label: "Date (UTC)" },
  { value: "time", label: "Time (UTC)" },
  { value: "datetime", label: "Date + time (UTC)" },
];

/** Clamp a typed digit count to the range both controls accept. Returns null
 *  for input that should not commit at all (empty / non-numeric), so a
 *  half-typed field never writes a garbage format. */
export function normalizeTickDigits(raw: string): number | null {
  if (raw.trim() === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return Math.max(0, Math.min(20, Math.round(value)));
}
