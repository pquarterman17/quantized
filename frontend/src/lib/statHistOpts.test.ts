import { describe, expect, it } from "vitest";

import { sanitizeStatPicks } from "./plotviewSanitize";
import { cleanDist2Extra } from "./statDist2Extra";
import { cleanHistFixed, FIT_CURVES, cumulativeRefusal, heightTitle, histOptsOf, histWire, pooledFixed } from "./statHistOpts";
import { countRefusal, MAX_HIST_BINS, widthRefusal } from "./statOptionRules";

describe("fixed-bin refusals", () => {
  it("2000 bins pass and 2001 fail", () => {
    expect(widthRefusal(10 / MAX_HIST_BINS, 0, 10)).toBeNull();
    expect(widthRefusal(10 / (MAX_HIST_BINS + 1), 0, 10)).toMatch(/makes 2001 bins; at most 2000/);
    expect(widthRefusal(0, 0, 10)).toMatch(/greater than 0/);
    expect(widthRefusal(1, undefined, 10)).toBeNull();
  });
  it("counts are whole numbers from 1 to 2000", () => {
    expect(countRefusal(0)).not.toBeNull();
    expect(countRefusal(2.5)).not.toBeNull();
    expect(countRefusal(2001)).not.toBeNull();
    expect(countRefusal(2000)).toBeNull();
  });
});

describe("saved options", () => {
  it("keeps a well-formed spec and drops every malformed one", () => {
    expect(cleanHistFixed({ width: 2, begin: 0, end: 10, closed: "right" })).toEqual({ width: 2, begin: 0, end: 10, closed: "right" });
    expect(cleanHistFixed({ count: 8 })).toEqual({ count: 8 });
    for (const bad of [null, 3, {}, { width: 2, count: 4 }, { width: -1 }, { width: 2, begin: 5, end: 5 }, { width: 0.0001, begin: 0, end: 10 }, { count: 1.5 }]) {
      expect(cleanHistFixed(bad)).toBeUndefined();
    }
  });
  it("is sparse inside dist2Extra and survives the round trip", () => {
    const e = cleanDist2Extra({ histFixed: { width: 2 }, histHeight: "density", histCum: true, histBogus: 1 });
    expect(e).toEqual({ histFixed: { width: 2 }, histHeight: "density", histCum: true });
    expect(cleanDist2Extra({ histHeight: "median", histCum: false, histFixed: {} })).toEqual({});
  });
});

describe("request fields", () => {
  it("sends nothing for no option, and the closed side only as the server names it", () => {
    expect(histOptsOf(undefined)).toBeUndefined();
    expect(histWire(undefined)).toEqual({});
    const o = histOptsOf({ histFixed: { width: 2, closed: "right" }, histHeight: "percent", histCum: true });
    expect(histWire(o)).toEqual({ fixed: { width: 2, closed: "right" }, height: "percent", cumulative: true });
    expect(histWire(histOptsOf({ histFixed: { count: 4 } }))).toEqual({ fixed: { count: 4, closed: "left" } });
  });
  it("names the Y title by the height", () => {
    expect(heightTitle(undefined)).toBeUndefined();
    expect(heightTitle({ cumulative: true })).toBeUndefined();
    expect(heightTitle({ height: "probability" })).toBe("Probability");
  });
  it("fills a blank begin and end from every panel's values", () => {
    expect(pooledFixed({ width: 1 }, [[3, 4], [0, 9, Number.NaN]])).toEqual({ width: 1, begin: 0, end: 9 });
    expect(pooledFixed({ width: 1, begin: 2 }, [[3, 4]])).toEqual({ width: 1, begin: 2, end: 4 });
    expect(pooledFixed({ width: 1, begin: 2, end: 5 }, [[100]])).toEqual({ width: 1, begin: 2, end: 5 });
    expect(pooledFixed(undefined, [[1]])).toBeUndefined();
  });
  it("says why a stacked or broken histogram has no cumulative line", () => {
    expect(cumulativeRefusal(true, false)).toMatch(/stacked/);
    expect(cumulativeRefusal(false, true)).toMatch(/broken/);
    expect(cumulativeRefusal(false, false)).toBeNull();
  });
});

describe("the saved fit names", () => {
  it("keep the four new families and their neighbours, and drop an unknown curve", () => {
    for (const fit of FIT_CURVES) expect(sanitizeStatPicks({ fit, barStack: true, barPercent: true })).toEqual({ fit, barStack: true, barPercent: true });
    expect(sanitizeStatPicks({ fit: "cauchy" }).fit).toBeUndefined();
  });
});
