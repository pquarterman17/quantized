// A nested category axis with plain separators: an outer name wider than its run (a narrow stage, two windows side by side) wrapped
// into the run instead of running into its neighbours and off the plot's edge. Names that fit keep the one-line look.
import { describe, expect, it } from "vitest";

import { categoryAxisLayout } from "./statRenderAxes";

const LABELS = [
  "Treatment = Placebo / Site = Oslo", "Treatment = Placebo / Site = Zurich",
  "Treatment = Low dose / Site = Oslo", "Treatment = Low dose / Site = Zurich",
  "Treatment = High dose / Site = Oslo", "Treatment = High dose / Site = Zurich",
];
const STYLE = { nestLabel: "Site" };

describe("nested axis, plain separators", () => {
  it("wraps an outer name that is wider than its run", () => {
    const l = categoryAxisLayout(LABELS, STYLE, undefined, 30);
    expect(l.outerLines).not.toBeNull();
    expect(l.outerLines!.some((lines) => lines.length > 1)).toBe(true);
    expect(l.outerLines!.map((lines) => lines.join(" "))).toEqual(["Treatment = Placebo", "Treatment = Low dose", "Treatment = High dose"]);
    expect(l.outerTurned).toBe(false);
  });
  it("leaves names that fit as they were: no extra lines, no extra depth", () => {
    const wide = categoryAxisLayout(LABELS, STYLE, undefined, 400);
    expect(wide.outerLines).toBeNull();
    const narrow = categoryAxisLayout(LABELS, STYLE, undefined, 30);
    expect(narrow.tableTop).toBeGreaterThan(wide.tableTop); // the wrapped lines have room of their own
  });
  it("keeps a name whole when one word is wider than its run (never cut or turned)", () => {
    const l = categoryAxisLayout(["lot = Anneal450CUnderVacuum / w = 1", "lot = B / w = 1"], { nestLabel: "w" }, undefined, 20);
    expect(l.outerLines).toBeNull();
    expect(l.tiers?.[0].label).toBe("lot = Anneal450CUnderVacuum");
  });
});

describe("nested axis: the wrapped outer names never cost the inner labels their room", () => {
  const AUTO = { nestLabel: "Site", fit: "auto" } as never; // the stage's own style: long labels fit their slot
  it("a tight canvas cap keeps the inner labels wrapped, with the outer names whole", () => {
    for (const cap of [90, 80]) {
      const l = categoryAxisLayout(LABELS, AUTO, cap, 35);
      expect(l.outerLines).toBeNull();
      expect(l.lines.slice(0, 2)).toEqual([["Site =", "Oslo"], ["Site =", "Zurich"]]);
      expect(l.step).toBe(1);
    }
  });
  it("a roomy cap wraps the outer names and leaves the inner labels exactly as they were", () => {
    const roomy = categoryAxisLayout(LABELS, AUTO, 400, 35);
    expect(roomy.outerLines).not.toBeNull();
    expect(roomy.lines.slice(0, 2)).toEqual([["Site =", "Oslo"], ["Site =", "Zurich"]]);
  });
});
