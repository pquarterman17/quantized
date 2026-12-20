// Which way a spectrum's peaks point. An absorption band of a TRANSMITTANCE spectrum is a dip, so
// the Peaks tools (find, fit, integrate, align, label) must search it downward; for everything else
// they look up. The setting "Peaks point" is Automatic (default) | Up | Down; Automatic decides per
// DATASET, from the Y column that is searched (its label or unit and the technique), never from the
// whole file. Pure, no store.
//
// What Automatic calls a transmittance:
//   - the column NAMED transmittance / transmission, whatever the unit; or
//   - the short forms "%T", "T (%)" and a bare "T" with a percent unit, but ONLY in a spectroscopy
//     file: a column called T is a temperature everywhere else, and %T next to a Wavenumber is not.
// and never in an XRD, reflectometry or map file (their peaks go up; "transmission" there is a
// detector or a beam, not an absorption spectrum).

export type PeakPoint = "auto" | "up" | "down";
export type PeakDirection = "up" | "down";

export const PEAK_POINTS: readonly PeakPoint[] = ["auto", "up", "down"];

/** The slice of a dataset the decision reads. */
export interface DirectionSource {
  labels?: readonly string[];
  units?: readonly string[];
  metadata?: Record<string, unknown>;
}

export interface DirectionChoice {
  direction: PeakDirection;
  /** true: decided by Automatic from the column; false: the user chose. */
  auto: boolean;
  /** Why, in words for the panel; null when nothing needs saying (peaks up, as ever). */
  reason: string | null;
}

const LONG_NAME = /\b(transmittance|transmission|transmissivity)\b/i;
const SHORT_NAME = /^\s*(%\s*T|T\s*\(\s*%\s*\)|T\s*\[\s*%\s*\]|T)\s*$/i;
const PERCENT_UNIT = /^\s*(%|%\s*T|percent)\s*$/i;
const NEVER_DIPS = /^(xrd|reflectometry|neutron\.reflectometry)/i;

const technique = (m: Record<string, unknown> | undefined): string => (typeof m?.technique === "string" ? m.technique : "");

/** Does this Y column hold a transmittance (absorption bands are dips)? */
export function isTransmittanceColumn(label: string, unit: string, metadata?: Record<string, unknown>): boolean {
  const tech = technique(metadata);
  if (NEVER_DIPS.test(tech) || metadata?.scan_kind === "reflectivity" || metadata?.is2D === true) return false;
  if (LONG_NAME.test(label) || LONG_NAME.test(unit)) return true;
  if (!/^spectroscopy/i.test(tech)) return false;
  const short = SHORT_NAME.exec(label);
  if (!short) return /^\s*%\s*T\s*$/i.test(unit);
  const named = short[1]!.replace(/\s/g, "").toLowerCase();
  return named !== "t" || PERCENT_UNIT.test(unit);
}

const WHY_COLUMN = "the column is a transmittance";

/** The direction one dataset's Y column is searched in under the user's setting. */
export function resolvePeakDirection(point: PeakPoint | undefined, data: DirectionSource | null | undefined, yKey: number | null): DirectionChoice {
  if (point === "up") return { direction: "up", auto: false, reason: null };
  if (point === "down") return { direction: "down", auto: false, reason: "set to Down" };
  const column = yKey ?? 0;
  const dips = !!data && isTransmittanceColumn(data.labels?.[column] ?? "", data.units?.[column] ?? "", data.metadata);
  return dips ? { direction: "down", auto: true, reason: WHY_COLUMN } : { direction: "up", auto: true, reason: null };
}

/** The panel's one line: what was searched and why. Null when peaks were searched, as usual. */
export function directionNote(choice: DirectionChoice | null): string | null {
  return choice && choice.direction === "down" ? `Searching for dips: ${choice.reason}.` : null;
}

/** The one line a Batch integrate or Align window shows about the direction: what the Peaks panel's setting makes of it. */
export const pointSays = (point: PeakPoint): string =>
  point === "auto" ? "Peaks point: Automatic, each dataset by its own Y column (a transmittance is read as dips)."
    : `Peaks point: ${point === "down" ? "Down" : "Up"}, as set in the Peaks panel, for every dataset.`;

/** `overrides` (the changed find settings) split into the request fields and the setting that is NOT one:
 *  the wire takes `direction`, resolved per dataset, never the user's "auto". */
export function splitPoint<T extends object>(overrides: T & { point?: PeakPoint }): { rest: Omit<T, "point">; point: PeakPoint } {
  const { point, ...rest } = overrides;
  return { rest, point: point ?? "auto" };
}

/** The request field for a direction: nothing for peaks (the route's default), so a request for
 *  peaks stays exactly what it always was. */
export const directionField = (d: PeakDirection): { direction?: "down" } => (d === "down" ? { direction: "down" } : {});

/** Height and prominence of a manual candidate from the apex of its Y: dips have negative heights. */
export const signedHeight = (magnitude: number, d: PeakDirection): number => (d === "down" ? -magnitude : magnitude);
