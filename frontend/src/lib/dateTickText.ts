// The automatic text of date ticks, one rule for the screen (`tickFormatter` in lib/uplotOpts.ts) and the export (calc/date_tick_text.py),
// pinned by tests/fixtures/wire/date_tick_text.json (written by lib/dateLabelFit.test.ts, read by tests/test_date_tick_text.py).
// Eager (the first paint draws it), so small.

const DAY = 86_400;

export type DateMode = "date" | "time" | "datetime";

/** `YYYY-MM-DDTHH:MM:SS` of an epoch second in UTC, or null when it is no date (not finite, past the range of a Date). */
export const iso = (t: number): string | null => {
  try {
    return new Date(t * 1000).toISOString().slice(0, 19);
  } catch {
    return null;
  }
};

/** The automatic text of date ticks (any order), the same on screen and in the export (`calc/date_tick_text.py`): ISO-like, its parts
 *  following the span the ticks cover. Ticks all at midnight read as dates (a year, a month or a day, by the coarsest they all are);
 *  ticks a whole number of days apart, all at one time of day, read as dates too; otherwise a time of day, with seconds when the ticks are closer than a minute, and the date once, on the first tick and where the
 *  day changes, never on every tick of one day. The `time` format keeps the clock alone while the ticks are closer than a day. */
export function dateTickTexts(ticks: readonly number[], mode: DateMode): (string | null)[] {
  const at = ticks.map(iso);
  const t = ticks.filter((_, i) => at[i]).sort((a, b) => a - b);
  const step = t.reduce((m, x, i) => (i && x > t[i - 1] && (!m || x - t[i - 1] < m) ? x - t[i - 1] : m), 0); // 0: one tick alone
  const f = (x: number, a: number, b: number) => iso(x)!.slice(a, b);
  const days = step >= DAY && step % DAY === 0 && t.every((x) => x % DAY === t[0] % DAY); // whole days apart, all at one time of day (ticks anchored at an axis start of noon): the date says it all
  const whole = (t.every((x) => x % DAY === 0) && (mode !== "time" || step >= DAY)) || (mode === "date" && !step) || (days && mode !== "time");
  const part = step && t.every((x) => f(x, 5, 10) === "01-01") ? 4 : step && t.every((x) => f(x, 8, 10) === "01") ? 7 : 10;
  const secs = step ? step < 60 || t.some((x) => x % 60) : mode === "time";
  return ticks.map((x, i) => {
    const s = at[i];
    if (!s) return null;
    if (whole) return s.slice(0, part);
    const day = mode !== "time" && (!t.indexOf(x) || f(t[t.indexOf(x) - 1], 0, 10) !== s.slice(0, 10)) ? `${s.slice(0, 10)} ` : "";
    return day + s.slice(11, secs ? 19 : 16);
  });
}
