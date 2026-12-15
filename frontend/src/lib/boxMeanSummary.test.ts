import { describe, expect, it } from "vitest";

import { lookHasMean, lookMeanOn, shownSummary, summaryPatch } from "./boxMeanSummary";
import type { BoxLooks } from "./boxLook";

const withMean = (on: boolean): BoxLooks => ({ "*": { fillColor: "#403990", mean: { on, shape: "circle", size: 5 } }, C: { fillColor: "#80A6E2" } });
const noMean: BoxLooks = { "*": { fillColor: "#403990" } };

describe("the summary control of a box page whose mean is a look mark", () => {
  it("reads the mean the plot draws, whichever way it is drawn", () => {
    expect(shownSummary("none", withMean(true))).toBe("mean"); // an Origin page: the look draws it
    expect(shownSummary("none", withMean(false))).toBe("none");
    expect(shownSummary("none", noMean)).toBe("none");
    expect(shownSummary("mean", noMean)).toBe("mean"); // the stage's own marker
    expect(shownSummary("median", withMean(true))).toBe("median");
    expect(lookMeanOn(undefined)).toBe(false);
    expect(lookHasMean(withMean(false))).toBe(true);
  });

  it("none switches the look's mean off, and mean switches it back on without adding a second marker", () => {
    const off = summaryPatch("none", withMean(true));
    expect(off.summary).toBe("none");
    expect(off.looks?.["*"]?.mean).toEqual({ on: false, shape: "circle", size: 5 }); // its shape and size are kept
    expect(off.looks?.C).toEqual({ fillColor: "#80A6E2" });
    const on = summaryPatch("mean", off.looks);
    expect(on.summary).toBe("none"); // the look draws it, the stage's own marker stays off
    expect(on.looks?.["*"]?.mean?.on).toBe(true);
  });

  it("another summary replaces the page's mean", () => {
    const p = summaryPatch("median", withMean(true));
    expect(p.summary).toBe("median");
    expect(lookMeanOn(p.looks)).toBe(false);
  });

  it("a page whose looks hold no mean is the stage's own summary, untouched", () => {
    expect(summaryPatch("mean", noMean)).toEqual({ summary: "mean" });
    expect(summaryPatch("none", undefined)).toEqual({ summary: "none" });
    expect(summaryPatch("none", withMean(false))).toEqual({ summary: "none" }); // already off: no looks rewritten
  });
});
