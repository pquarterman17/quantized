import { describe, expect, it } from "vitest";

import { emptyLayout, stackOf, tileAll } from "./ops";
import { weightPageShares } from "./pageTile";
import { plotRef } from "./refs";

const plot = plotRef("win-plain");
const page = plotRef("win-page");
const isPage = (r: string): boolean => r === page;
const tiled = (refs: string[]) => tileAll(emptyLayout(), refs as never[]);

describe("weightPageShares", () => {
  it("gives a page more than the equal column when the centre is 590 px wide, the plot keeping 200 px", () => {
    const out = weightPageShares(tiled([plot, page]), [plot, page], isPage, 590);
    const shares = [plot, page].map((r) => out.placements[r]!.share);
    expect(shares[0] + shares[1]).toBeCloseTo(1, 9);
    expect(shares[1] * 572).toBeGreaterThan(286 + 70);
    expect(shares[0] * 572).toBeCloseTo(200, 0);
    expect(out.centre).toBe("row");
    expect(stackOf(out, "centre")).toEqual([plot, page]);
  });

  it("changes nothing without a page, with one window, with four, or when the equal column already holds a page", () => {
    const two = tiled([plot, page]);
    expect(weightPageShares(two, [plot, page], () => false, 590)).toBe(two);
    expect(weightPageShares(tiled([page]), [page], isPage, 590).centre).toBe("grid");
    const four = tiled([plot, page, plotRef("a"), plotRef("b")]);
    expect(weightPageShares(four, [plot, page, plotRef("a"), plotRef("b")], isPage, 590)).toBe(four);
    expect(weightPageShares(two, [plot, page], isPage, 1400)).toBe(two);
    expect(weightPageShares(two, [plot, page], isPage, 0)).toBe(two);
  });

  it("keeps every share positive and summing to 1 for three windows", () => {
    const refs = [plot, page, plotRef("c")];
    const out = weightPageShares(tiled(refs), refs, isPage, 700);
    const s = refs.map((r) => out.placements[r]!.share);
    expect(Math.min(...s)).toBeGreaterThan(0);
    expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(s[1]).toBeGreaterThan(s[0]);
  });
});
