// Walkthrough U1: a window opening into a docked column keeps a usable height (columnFit.ts).
import { describe, expect, it } from "vitest";

import { checkInvariants } from "../../test/windowLayoutInvariants";
import { fitMinHeight, MIN_COLUMN_WINDOW_PX, SQUEEZE_FLOOR_PX } from "./columnFit";
import { dock, emptyLayout, float, reopen, stackOf } from "./ops";
import { ANALYSIS_SHARE, giveShare } from "./shares";
import type { WindowLayoutV1, WindowRef } from "./types";

const px = (l: WindowLayoutV1, r: WindowRef, len: number) => Math.round(l.placements[r]!.share * len);

/** Open `ref` into the right column the way reopenRef does (before the fit), then fit. */
function open(prev: WindowLayoutV1, ref: WindowRef, len: number, share?: number) {
  let next = reopen(prev, ref);
  if (share !== undefined) next = giveShare(next, ref, share);
  return { next, ...fitMinHeight(prev, next, ref, len) };
}

const base = (): WindowLayoutV1 => {
  let l = dock(emptyLayout(), "plot:a", "centre");
  for (const r of ["style", "data", "analysis"] as const) l = { ...l, placements: { ...l.placements, [r]: { slot: "right", order: 0, share: 1, lastSlot: "right", open: false } } };
  return dock(l, "style", "right");
};

describe("fitMinHeight", () => {
  it("three right-column windows each get at least the minimum on a normal desk", () => {
    const len = 824;
    let l = dock(base(), "data", "right");
    const a = open(l, "analysis", len, ANALYSIS_SHARE); // the share that left Data and Style 143 px each
    expect(px(a.next, "data", len)).toBeLessThan(MIN_COLUMN_WINDOW_PX);
    l = a.layout;
    checkInvariants(l);
    for (const r of ["style", "data", "analysis"] as const) expect(px(l, r, len), r).toBeGreaterThanOrEqual(MIN_COLUMN_WINDOW_PX);
    expect(a.fits).toBe(true);
  });

  it("a column that is short squeezes the others instead of crushing the newcomer", () => {
    const len = 574; // 1000x700 desk: three windows cannot all have 220
    const l = dock(base(), "data", "right");
    const a = open(l, "analysis", len, ANALYSIS_SHARE);
    checkInvariants(a.layout);
    expect(px(a.layout, "analysis", len)).toBeGreaterThanOrEqual(MIN_COLUMN_WINDOW_PX);
    for (const r of ["style", "data"] as const) expect(px(a.layout, r, len), r).toBeGreaterThanOrEqual(SQUEEZE_FLOOR_PX);
    expect(a.fits).toBe(true);
  });

  it("a fourth window when space is short is not left under its minimum: it does not fit, so the caller floats it", () => {
    const len = 574;
    let l = dock(dock(base(), "data", "right"), "analysis", "right");
    l = fitMinHeight(l, l, "analysis", len).layout;
    const fourth = dock(l, "tool:curvefit", "right");
    const r = fitMinHeight(l, fourth, "tool:curvefit", len);
    expect(r.fits).toBe(false); // 3 x 120 floor + 220 > 574
    const floated = float(l, "tool:curvefit");
    expect(stackOf(floated, "right")).toHaveLength(3); // what fitOpened returns for an opening window
    checkInvariants(r.layout);
  });

  it("a fourth window that does fit gets its minimum and the others keep their floor", () => {
    const len = 824;
    let l = dock(dock(base(), "data", "right"), "analysis", "right");
    l = fitMinHeight(l, l, "analysis", len).layout;
    const fourth = dock(l, "tool:curvefit", "right");
    const r = fitMinHeight(l, fourth, "tool:curvefit", len);
    checkInvariants(r.layout);
    expect(r.fits).toBe(true);
    expect(px(r.layout, "tool:curvefit", len)).toBeGreaterThanOrEqual(MIN_COLUMN_WINDOW_PX);
    for (const k of ["style", "data", "analysis"] as const) expect(px(r.layout, k, len), k).toBeGreaterThanOrEqual(SQUEEZE_FLOOR_PX);
  });

  it("a window the user had already dragged smaller than the floor is not grown or crushed further", () => {
    const len = 824;
    let l = dock(base(), "data", "right");
    l = { ...l, placements: { ...l.placements, style: { ...l.placements.style!, share: 0.08 }, data: { ...l.placements.data!, share: 0.92 } } };
    const a = open(l, "analysis", len, ANALYSIS_SHARE);
    expect(px(a.layout, "style", len)).toBeGreaterThanOrEqual(Math.round(0.08 * len) - 1);
    expect(px(a.layout, "analysis", len)).toBeGreaterThanOrEqual(MIN_COLUMN_WINDOW_PX);
  });

  it("is a no-op (the same object) when everyone already has room, for a lone window, and for a bottom or floating window", () => {
    const l = dock(base(), "data", "right");
    const spacious = fitMinHeight(l, l, "data", 900);
    expect(spacious.layout).toBe(l);
    const alone = dock(emptyLayout(), "style", "right");
    expect(fitMinHeight(alone, alone, "style", 100).layout).toBe(alone);
    const bottom = dock(dock(emptyLayout(), "tool:a", "bottom"), "tool:b", "bottom");
    expect(fitMinHeight(bottom, bottom, "tool:b", 100).layout).toBe(bottom);
    const fl = float(l, "analysis");
    expect(fitMinHeight(l, fl, "analysis", 100).layout).toBe(fl);
    expect(fitMinHeight(l, l, "data", 0).layout).toBe(l);
  });
});
