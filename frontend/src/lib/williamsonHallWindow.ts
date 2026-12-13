// The 2θ window of a Williamson-Hall fit (owner decision 2026-12-13): of the peaks LOADED into the section (a fitted peak
// table or typed rows), only those with From <= 2θ <= To enter the fit. A window with neither end is no window (every
// loaded peak). Ends are inclusive, as every other range here. The saved result records the window AND all loaded peaks,
// so it replays on exactly the peaks it used and its panel can say "peaks with 2θ in [a, b]: n of m". Pure: no store.

export interface WilliamsonHallWindow {
  /** Lowest 2θ taken, degrees. Absent = no lower end. */
  from?: number;
  /** Highest 2θ taken, degrees. Absent = no upper end. */
  to?: number;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const fmt = (v: number): string => String(Number(v.toPrecision(6)));

/** The window as typed (blank boxes = no end), or undefined when neither end is set. A box that is not a number is
 *  left out here; `williamsonHallWindowProblem` is what says so. */
export function williamsonHallWindowOf(from: string, to: string): WilliamsonHallWindow | undefined {
  const f = from.trim() === "" ? NaN : Number(from);
  const t = to.trim() === "" ? NaN : Number(to);
  const window: WilliamsonHallWindow = { ...(Number.isFinite(f) ? { from: f } : {}), ...(Number.isFinite(t) ? { to: t } : {}) };
  return window.from !== undefined || window.to !== undefined ? window : undefined;
}

/** Why the typed boxes are not a usable window ("" = fine, or none set). */
export function williamsonHallWindowProblem(from: string, to: string): string {
  for (const [name, text] of [["From", from], ["To", to]] as const) {
    if (text.trim() !== "" && !Number.isFinite(Number(text))) return `The 2θ window's ${name} (${text.trim()}) is not a number.`;
  }
  const w = williamsonHallWindowOf(from, to);
  if (w?.from !== undefined && w.to !== undefined && !(w.from < w.to)) return `The 2θ window's From (${fmt(w.from)}) must be below its To (${fmt(w.to)}).`;
  return "";
}

/** "[30, 50]°", "≥ 30°" or "≤ 50°". */
export function williamsonHallWindowText(w: WilliamsonHallWindow): string {
  if (w.from !== undefined && w.to !== undefined) return `[${fmt(w.from)}, ${fmt(w.to)}]°`;
  return w.from !== undefined ? `≥ ${fmt(w.from)}°` : `≤ ${fmt(w.to ?? 0)}°`;
}

/** The loaded peaks the window keeps (all of them with no window), order kept. */
export function williamsonHallInWindow<T extends { twoTheta: number }>(rows: readonly T[], w: WilliamsonHallWindow | undefined): T[] {
  if (!w) return [...rows];
  return rows.filter((r) => (w.from === undefined || r.twoTheta >= w.from) && (w.to === undefined || r.twoTheta <= w.to));
}

/** "peaks with 2θ in [30, 50]°: 3 of 5", or "3 peaks" with no window. */
export function williamsonHallWindowSummary(used: number, loaded: number, w: WilliamsonHallWindow | undefined): string {
  return w ? `peaks with 2θ in ${williamsonHallWindowText(w)}: ${used} of ${loaded}` : `${used} peak${used === 1 ? "" : "s"}`;
}

/** Why the window cannot be applied to `rows` ("" = it can): From must be below To, and at least 2 loaded peaks must fall
 *  inside it (the fit is a line). Refuses, never widens to every peak. */
export function williamsonHallWindowRefusal(rows: readonly { twoTheta: number }[], w: WilliamsonHallWindow | undefined): string {
  if (!w) return "";
  if (w.from !== undefined && !finite(w.from)) return "The 2θ window's From is not a number.";
  if (w.to !== undefined && !finite(w.to)) return "The 2θ window's To is not a number.";
  if (w.from !== undefined && w.to !== undefined && !(w.from < w.to)) return `The 2θ window's From (${fmt(w.from)}) must be below its To (${fmt(w.to)}).`;
  const used = williamsonHallInWindow(rows, w).length;
  return used >= 2 ? "" : `${williamsonHallWindowSummary(used, rows.length, w)}: Williamson–Hall needs at least 2 peaks. Widen the 2θ window or clear it.`;
}

/** Parse a recorded window (a `.dwk` is user-editable JSON): undefined when none is recorded, null when it is malformed
 *  (the caller then refuses the whole result: a bad window is never read as "every peak"). */
export function parseWilliamsonHallWindow(raw: unknown): WilliamsonHallWindow | undefined | null {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).some((k) => k !== "from" && k !== "to")) return null;
  if ((r.from !== undefined && !finite(r.from)) || (r.to !== undefined && !finite(r.to))) return null;
  if (r.from === undefined && r.to === undefined) return null;
  if (finite(r.from) && finite(r.to) && !(r.from < r.to)) return null;
  return { ...(finite(r.from) ? { from: r.from } : {}), ...(finite(r.to) ? { to: r.to } : {}) };
}
