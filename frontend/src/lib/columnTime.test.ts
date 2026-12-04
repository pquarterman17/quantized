// Date, time, month and weekday columns: every pattern drawn, every typed form read back, every refusal with its
// reason, the conversions of plain numbers, the reader of a column's kind, and the saved shape. All UTC: this file
// also runs under TZ=America/New_York and TZ=Asia/Kolkata, and across the daylight-saving days.

import { describe, expect, it } from "vitest";

import { columnTimeKind, flagKind } from "./columnKind";
import { sanitizeColumnProps } from "./columnProps";
import { DATE_PATTERNS, NAME_PATTERNS, SAMPLE_INSTANT, TIME_PATTERNS, formatTimeCell, isoText, type ColumnTime } from "./columnTime";
import { planTimeFormat } from "./columnTimePlan";
import { convertNumber, parseTimeCell } from "./columnTimeParse";
import { formatTimeStat } from "./columnTimeStats";
import { makeEpoch } from "./formulaCalendar";
import type { Dataset } from "./types";

const date = (pattern: string): ColumnTime => ({ kind: "date", pattern });
const T = makeEpoch(2026, 3, 24, 15, 4, 5); // a Tuesday

describe("drawing", () => {
  it("draws each date pattern", () => {
    const want: Record<string, string> = {
      "YYYY-MM-DD": "2026-03-24",
      "YYYY-MM-DD HH:MM": "2026-03-24 15:04",
      "YYYY-MM-DD HH:MM:SS": "2026-03-24 15:04:05",
      "DD.MM.YYYY": "24.03.2026",
      "DD/MM/YYYY": "24/03/2026",
      "MM/DD/YYYY": "03/24/2026",
      "D MMM YYYY": "24 Mar 2026",
      "MMM YYYY": "Mar 2026",
      YYYY: "2026",
    };
    expect(SAMPLE_INSTANT).toBe(T);
    for (const p of DATE_PATTERNS) expect(formatTimeCell(T, date(p))).toBe(want[p]);
  });

  it("draws each time pattern, wrapping every 24 hours", () => {
    const s = 15 * 3600 + 4 * 60 + 5.25;
    const want = ["15:04", "15:04:05", "15:04:05.250", "3:04 PM"];
    TIME_PATTERNS.forEach((p, i) => expect(formatTimeCell(s, { kind: "time", pattern: p })).toBe(want[i]));
    expect(formatTimeCell(86400 + 3600, { kind: "time", pattern: "HH:MM" })).toBe("01:00");
    expect(formatTimeCell(0, { kind: "time", pattern: "h:MM AM/PM" })).toBe("12:00 AM");
    expect(formatTimeCell(12 * 3600, { kind: "time", pattern: "h:MM AM/PM" })).toBe("12:00 PM");
  });

  it("draws months and weekdays, and shows the number it cannot draw", () => {
    const names = NAME_PATTERNS.map((p) => formatTimeCell(3, { kind: "month", pattern: p }));
    expect(names).toEqual(["3", "Mar", "March"]);
    expect(formatTimeCell(1, { kind: "weekday", pattern: "March" })).toBe("Sunday");
    expect(formatTimeCell(7, { kind: "weekday", pattern: "Mar" })).toBe("Sat");
    expect(formatTimeCell(13, { kind: "month", pattern: "Mar" })).toBe("13");
    expect(formatTimeCell(2.5, { kind: "weekday", pattern: "Mar" })).toBe("2.5");
    expect(formatTimeCell(Number.NaN, date("YYYY"))).toBe("—");
    expect(formatTimeCell(1e15, date("YYYY"))).toBe("1000000000000000"); // not a calendar year: the number
  });

  it("agrees with weekday() (1 = Sunday) for a known day", () => {
    // 2026-03-24 is a Tuesday = 3; the epoch day itself (1970-01-01) was a Thursday = 5
    expect(formatTimeCell(0, { kind: "weekday", pattern: "March" })).toBe("0"); // 0 is not a weekday number
    expect(new Date(T * 1000).getUTCDay() + 1).toBe(3);
  });

  it("keeps fractions of a second only where the pattern or the legacy look says so", () => {
    expect(formatTimeCell(T + 0.5, date("YYYY-MM-DD HH:MM:SS"))).toBe("2026-03-24 15:04:05.500");
    expect(formatTimeCell(T + 0.5, date("YYYY-MM-DD HH:MM"))).toBe("2026-03-24 15:04");
    expect(isoText(T)).toBe("2026-03-24 15:04:05");
    expect(isoText(Number.NaN)).toBe("");
  });

  it("does not move across daylight-saving days or time zones (calendar arithmetic, no Date)", () => {
    for (const [y, m, d] of [[2026, 3, 8], [2026, 11, 1], [2026, 3, 29], [2026, 10, 25]] as const) {
      const noon = makeEpoch(y, m, d, 12, 0, 0);
      expect(formatTimeCell(noon, date("YYYY-MM-DD HH:MM"))).toBe(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")} 12:00`);
      expect(formatTimeCell(noon + 86400, date("YYYY-MM-DD HH:MM"))).toMatch(/12:00$/);
    }
  });
});

describe("typing and pasting", () => {
  it("reads ISO in every date column, and the pattern's own order", () => {
    expect(parseTimeCell("2026-03-24 15:04", date("DD.MM.YYYY"))).toEqual({ value: makeEpoch(2026, 3, 24, 15, 4) });
    expect(parseTimeCell("24.03.2026", date("DD.MM.YYYY"))).toEqual({ value: makeEpoch(2026, 3, 24) });
    expect(parseTimeCell("1.3.2026 12:30", date("DD.MM.YYYY"))).toEqual({ value: makeEpoch(2026, 3, 1, 12, 30) });
    expect(parseTimeCell("03/04/2026", date("MM/DD/YYYY"))).toEqual({ value: makeEpoch(2026, 3, 4) }); // March 4
    expect(parseTimeCell("03/04/2026", date("DD/MM/YYYY"))).toEqual({ value: makeEpoch(2026, 4, 3) }); // 3 April
    expect(parseTimeCell("24 March 2026", date("D MMM YYYY"))).toEqual({ value: makeEpoch(2026, 3, 24) });
    expect(parseTimeCell("1-mar-2026", date("D MMM YYYY"))).toEqual({ value: makeEpoch(2026, 3, 1) });
    expect(parseTimeCell("Mar 2026", date("MMM YYYY"))).toEqual({ value: makeEpoch(2026, 3, 1) });
    expect(parseTimeCell("2026", date("YYYY"))).toEqual({ value: makeEpoch(2026, 1, 1) });
    expect(parseTimeCell("  ", date("YYYY"))).toEqual({ value: Number.NaN });
  });

  it("refuses with a reason: no 31 February, no two-digit year, no number, no guess", () => {
    const why = (t: string, p = "DD.MM.YYYY") => {
      const r = parseTimeCell(t, date(p));
      return "error" in r ? r.error : "";
    };
    expect(why("31.02.2026")).toMatch(/does not exist/);
    expect(why("2026-02-31", "YYYY-MM-DD")).not.toBe("");
    expect(why("01.03.26")).toMatch(/four digits/);
    expect(why("13/13/2026", "MM/DD/YYYY")).toMatch(/out of range/);
    expect(why("24.03.2026 25:00")).toMatch(/time is not real/);
    expect(why("45678", "YYYY-MM-DD")).toMatch(/number is not a date/);
    expect(why("tomorrow")).toMatch(/not a date/);
    expect(why("5 Foo 2026", "D MMM YYYY")).toMatch(/not a month name/);
    // a slash date is not read in a column whose pattern is dotted: no guessing between day and month
    expect(why("03/04/2026", "DD.MM.YYYY")).not.toBe("");
  });

  it("reads times, months and weekdays", () => {
    const time = { kind: "time", pattern: "HH:MM:SS" } as const;
    expect(parseTimeCell("15:04", time)).toEqual({ value: 54240 });
    expect(parseTimeCell("3:04:05.5 pm", time)).toEqual({ value: 54245.5 });
    expect(parseTimeCell("12:00 AM", time)).toEqual({ value: 0 });
    expect(parseTimeCell("90000", time)).toEqual({ value: 90000 }); // seconds since midnight, the column's own unit
    expect(parseTimeCell("24:00", time)).toHaveProperty("error");
    expect(parseTimeCell("13:00 PM", time)).toHaveProperty("error");
    expect(parseTimeCell("Mar", { kind: "month", pattern: "number" })).toEqual({ value: 3 });
    expect(parseTimeCell("december", { kind: "month", pattern: "number" })).toEqual({ value: 12 });
    expect(parseTimeCell("13", { kind: "month", pattern: "number" })).toHaveProperty("error");
    expect(parseTimeCell("Sun", { kind: "weekday", pattern: "Mar" })).toEqual({ value: 1 });
    expect(parseTimeCell("8", { kind: "weekday", pattern: "Mar" })).toHaveProperty("error");
  });

  it("round-trips every pattern's drawing through the parser", () => {
    for (const p of DATE_PATTERNS) {
      const text = formatTimeCell(T, date(p));
      const back = parseTimeCell(text, date(p));
      expect("value" in back && Number.isFinite(back.value)).toBe(true);
    }
    for (const p of NAME_PATTERNS) for (let m = 1; m <= 12; m++) expect(parseTimeCell(formatTimeCell(m, { kind: "month", pattern: p }), { kind: "month", pattern: p })).toEqual({ value: m });
  });
});

describe("converting plain numbers", () => {
  it("a day number lands on its own second, all day long: never the minute before, and equal times are equal numbers", () => {
    const day = (46047 - 25569) * 86400;
    for (let s = 0; s < 86400; s += 7) {
      expect(convertNumber(46047 + s / 86400, "excel-days", "date")).toEqual({ value: day + s });
      expect(convertNumber(2440587 + s / 86400, "origin-days", "date")).toEqual({ value: s });
      expect(convertNumber(s / 86400, "fraction-of-day", "time")).toEqual({ value: s });
      // The same noise in a number that was not converted here (a formula, an importer).
      expect(isoText(day + s - 2.4e-7)).toBe(isoText(day + s));
      expect(formatTimeCell(day + s - 2.4e-7, { kind: "date", pattern: "YYYY-MM-DD HH:MM" })).toBe(formatTimeCell(day + s, { kind: "date", pattern: "YYYY-MM-DD HH:MM" }));
    }
  });

  it("Excel days, Origin day numbers, fractions of a day, with the 1900 quirk refused", () => {
    expect(convertNumber(25569, "excel-days", "date")).toEqual({ value: 0 });
    expect(convertNumber(46105.5, "excel-days", "date")).toEqual({ value: (46105.5 - 25569) * 86400 });
    expect(convertNumber(2440587, "origin-days", "date")).toEqual({ value: 0 });
    expect(convertNumber(2440588.25, "origin-days", "date")).toEqual({ value: 86400 * 1.25 });
    expect(convertNumber(59, "excel-days", "date")).toHaveProperty("error");
    expect(convertNumber(1e9, "excel-days", "date")).toHaveProperty("error");
    expect(convertNumber(0.5, "fraction-of-day", "time")).toEqual({ value: 43200 });
    expect(convertNumber(0.5, "fraction-of-day", "date")).toHaveProperty("error");
    expect(convertNumber(43200, "midnight-seconds", "date")).toHaveProperty("error");
    expect(convertNumber(1.5 * 86400, "epoch-seconds", "time")).toEqual({ value: 43200 });
    expect(convertNumber(Number.NaN, "excel-days", "date")).toEqual({ value: Number.NaN });
  });
});

const sheet = (extra: Partial<Dataset> = {}, meta: Record<string, unknown> = {}): Dataset => ({
  id: "d",
  name: "d",
  data: { time: [1, 2, 3], values: [[25569, 0], [25570, 1], [Number.NaN, 2]], labels: ["A", "B"], units: ["", ""], metadata: meta },
  ...extra,
} as Dataset);

describe("the reader of a column's kind", () => {
  it("reads the X flags first, then time_columns, then the user's format, and the user's pattern wins for what is shown", () => {
    const flagged = sheet({}, { time_is_datetime: true });
    expect(columnTimeKind(flagged, -1)).toEqual({ kind: "date", pattern: "auto" });
    const chosen = sheet({ columnProps: { [-1]: { format: { kind: "date", digits: 0, pattern: "DD.MM.YYYY" } } } }, { time_is_datetime: true });
    expect(columnTimeKind(chosen, -1)).toEqual({ kind: "date", pattern: "DD.MM.YYYY" });
    // the importer says dates: a time pattern of the user's is ignored there
    const clash = sheet({ columnProps: { [-1]: { format: { kind: "time", digits: 0, pattern: "HH:MM" } } } }, { time_is_datetime: true });
    expect(columnTimeKind(clash, -1)?.kind).toBe("date");
    expect(columnTimeKind(sheet({}, { time_is_clock: true }), -1)).toEqual({ kind: "time", pattern: "auto" });
    expect(columnTimeKind(sheet({}, { time_columns: { B: "clock" } }), 1)).toEqual({ kind: "time", pattern: "auto" });
    expect(flagKind({ time_columns: { B: "clock" } }, ["A", "B"], 0)).toBeNull();
    expect(columnTimeKind(sheet({ columnProps: { 0: { format: { kind: "weekday", digits: 0, pattern: "Mar" } } } }), 0)).toEqual({ kind: "weekday", pattern: "Mar" });
    expect(columnTimeKind(sheet(), 0)).toBeNull();
  });

  it("an unknown kind or pattern in memory reads as plain numbers", () => {
    const bad = sheet({ columnProps: { 0: { format: { kind: "date", digits: 0, pattern: "Y-M-D" } } } });
    expect(columnTimeKind(bad, 0)).toBeNull();
  });
});

describe("what is saved", () => {
  it("keeps a known kind with a known pattern, and drops anything else when it is read (the number shows)", () => {
    const raw = {
      0: { format: { kind: "date", digits: 0, pattern: "DD.MM.YYYY" } },
      1: { format: { kind: "date", digits: 0, pattern: "free text" } },
      2: { format: { kind: "fortnight", digits: 0, pattern: "x" } },
      3: { comment: "kept", format: { kind: "month", pattern: "Mar" } },
    };
    const out = sanitizeColumnProps(raw, 4);
    expect(out?.[0]?.format).toEqual({ kind: "date", digits: 0, pattern: "DD.MM.YYYY" });
    expect(out?.[1]).toBeUndefined();
    expect(out?.[2]).toBeUndefined();
    expect(out?.[3]).toEqual({ comment: "kept", format: { kind: "month", digits: 0, pattern: "Mar" } });
  });
});

describe("a plan for the Format dialog", () => {
  it("converts numbers, lists what cannot be read, and refuses a computed column and a clash of kinds", () => {
    const ds = sheet();
    const ok = planTimeFormat(ds, [0], date("YYYY-MM-DD"), "excel-days");
    expect(ok.edits).toHaveLength(2); // the NaN cell is missing already and stays so
    expect(ok.edits[0].value).toBe(0);
    const bad = planTimeFormat(sheet({ data: { ...ds.data, values: [[10], [25570], [1]] } }), [0], date("YYYY-MM-DD"), "excel-days");
    expect(bad.refused.map((r) => r.row)).toEqual([0, 2]);
    const formula = planTimeFormat(sheet({ formulas: [{} as never] }), [1], date("YYYY"), "excel-days");
    expect(formula.problem).toMatch(/computed/);
    expect(planTimeFormat(sheet({}, { time_is_datetime: true }), [-1], { kind: "time", pattern: "HH:MM" }, "as-is").problem).toMatch(/already holds dates/);
    expect(planTimeFormat(ds, [0], { kind: "month", pattern: "number" }, "excel-days").problem).toBeTruthy();
  });

  it("reads a text column's cells as dates, listing the ones it cannot read", () => {
    const ds = sheet({}, {});
    const text: Dataset = { ...ds, data: { ...ds.data, values: [[0, 0], [1, 1], [2, 2]], cat_levels: { 0: ["2026-03-01", "not a date", ""] } } };
    const plan = planTimeFormat(text, [0], date("YYYY-MM-DD"), "as-is");
    expect(plan.texts[0].cells[0]).toBe(makeEpoch(2026, 3, 1));
    expect(plan.refused).toMatchObject([{ col: 0, row: 1, shown: "not a date" }]);
    expect(plan.texts[0].cells[2]).toBeNaN();
  });
});

describe("the statistics of such a column", () => {
  const plain = (_k: string, v: unknown) => String(v);
  it("places as dates, spreads as days, no sum", () => {
    const d = date("YYYY-MM-DD");
    expect(formatTimeStat("min", T, d, plain)).toBe("2026-03-24");
    expect(formatTimeStat("mean", T, d, plain)).toBe("2026-03-24");
    expect(formatTimeStat("std", 172800, d, plain)).toBe("2 d");
    expect(formatTimeStat("sum", 5, d, plain)).toBe("—");
    expect(formatTimeStat("var", 5, d, plain)).toBe("—");
    expect(formatTimeStat("N", 3, d, plain)).toBe("3");
    expect(formatTimeStat("mean", 3, { kind: "month", pattern: "Mar" }, plain)).toBe("—");
    expect(formatTimeStat("max", 3, { kind: "month", pattern: "Mar" }, plain)).toBe("Mar");
    expect(formatTimeStat("range", 90, { kind: "time", pattern: "auto" }, plain)).toBe("90 s");
  });
});
