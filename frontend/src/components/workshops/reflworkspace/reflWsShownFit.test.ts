// The plots always show the table's values: a fit only while it still is the table.

import { describe, expect, it } from "vitest";

import { makeRecord } from "../reflectivity/reflFit.testkit";
import { chiText } from "./reflWsHeaderText";
import { savedMatchesModel, shownFit } from "./reflWsShownFit";

const rec = () => makeRecord();
const request = (r = rec()) => r.result.parameters.map((p) => ({ name: p.name, value: p.value }));
const withCurves = () => ({ ...rec(), curves: { channels: [], sld: [] } }) as unknown as ReturnType<typeof rec>;

describe("which fit the plots draw", () => {
  it("the live fit while it is current; nothing of it once the table has moved on", () => {
    expect(shownFit({ showingLive: true, stale: false, picked: false, selected: null, request: null, curveCount: 1 })).toEqual({ live: true, saved: null });
    expect(shownFit({ showingLive: true, stale: true, picked: false, selected: withCurves(), request: request(), curveCount: 1 })).toEqual({ live: false, saved: null });
  });
  it("a saved fit that was picked shows as saved, whatever the table holds", () => {
    const s = withCurves();
    expect(shownFit({ showingLive: false, stale: false, picked: true, selected: s, request: [], curveCount: 1 }).saved).toBe(s);
  });
  it("a saved fit nobody picked shows only while the table still has exactly its values", () => {
    const s = withCurves();
    expect(shownFit({ showingLive: false, stale: false, picked: false, selected: s, request: request(s), curveCount: s.request.channels.length }).saved).toBe(s);
    const moved = request(s).map((p, i) => (i === 0 ? { ...p, value: p.value * 1.01 } : p));
    expect(shownFit({ showingLive: false, stale: false, picked: false, selected: s, request: moved, curveCount: s.request.channels.length }).saved).toBeNull();
    expect(savedMatchesModel(s, request(s), s.request.channels.length + 1)).toBe(false);
  });
});

describe("the number beside the status chip", () => {
  const result = { weighting: "dr" as const, reduced_chi2: 1.2, reduced_sum_sq_log: null };
  it("an out-of-date fit shows the table's own reduced chi-squared, never the old fit's", () => {
    const c = chiText({ running: false, result, stale: true, startingChi2: 3.4 });
    expect(c).toMatchObject({ kind: "live", text: "reduced χ² 3.4" });
    expect(c?.title).toMatch(/out of date/);
    expect(chiText({ running: false, result, stale: true, startingChi2: null })).toBeNull();
    expect(chiText({ running: false, result, stale: false, startingChi2: null })?.kind).toBe("fitted");
  });
});
