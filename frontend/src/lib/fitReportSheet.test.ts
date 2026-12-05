// The report sheet's reading comforts: general number format, local date.
import { afterEach, describe, expect, it, vi } from "vitest";

import { formatNumber } from "./columnProps";
import { localDate, reportColumnProps, reportSheetData } from "./fitReportSheet";
import type { FitReportResult } from "./api/fitReport";

const G = { kind: "general", digits: 6 } as const;

describe("General number format", () => {
  it("reads like the fit panel: counts whole, 6 significant digits, an exponent only far from 1", () => {
    const read = (v: number) => formatNumber(v, G);
    expect(read(13)).toBe("13");
    expect(read(2)).toBe("2");
    expect(read(1.98735123)).toBe("1.98735");
    expect(read(0.0199978123)).toBe("0.0199978");
    expect(read(1.973e-23)).toBe("1.973e-23");
    expect(read(4.06456e-20)).toBe("4.06456e-20");
    expect(read(4529)).toBe("4529");
    expect(read(2.5e6)).toBe("2.5e+6");
    expect(read(1e5)).toBe("1e+5");
    expect(read(0)).toBe("0");
    expect(read(-0.5)).toBe("-0.5");
    expect(formatNumber(Number.NaN, G)).toBe("—");
  });
});

const REP: FitReportResult = {
  level: 0.95, parameters: [{ value: 1.98735123, error: 0.1, t: 2, prob: 1e-9, lcl: 1, ucl: 3 }], anova: [],
  covariance: null, correlation: null, stats: { n: 13, dof: 11, rss: 1, reducedChiSq: 1, R2: 1, adjR2: 1, rootMSE: 1 },
};

describe("report sheet columns", () => {
  it("formats the number columns in General and keeps the stored values at full precision", () => {
    const data = reportSheetData({ sourceName: "s", sheetName: "t", model: "Linear", equation: "y", xName: "x", yName: "y", paramNames: ["m"], weighted: false, rep: REP, date: "2026-12-04" });
    const props = reportColumnProps(data);
    for (const c of [3, 4, 5, 6, 7, 8]) expect(props[c]!.format).toEqual(G);
    for (const c of [0, 1, 2]) expect(props[c]!.format).toBeUndefined();
    expect(data.values.find((r) => r[3] === 1.98735123)).toBeDefined();
  });
});

describe("localDate", () => {
  afterEach(() => vi.useRealTimers());
  it("is the date on the user's clock, late evening and just after midnight alike", () => {
    expect(localDate(new Date(2026, 11, 4, 23, 30))).toBe("2026-12-04");
    expect(localDate(new Date(2026, 11, 5, 0, 30))).toBe("2026-12-05");
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 4, 23, 59));
    expect(localDate()).toBe("2026-12-04");
    vi.setSystemTime(new Date(2027, 0, 1, 0, 1));
    expect(localDate()).toBe("2027-01-01");
  });
});
