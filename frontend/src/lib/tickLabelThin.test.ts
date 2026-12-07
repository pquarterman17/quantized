import { describe, expect, it } from "vitest";

import { keptLabels } from "./tickLabelThin";

describe("keptLabels (the export's number rule, `calc/figure_tick_crowd.py`)", () => {
  it("keeps every number that has its room", () => {
    expect(keptLabels([0, 40, 80, 120], 16)).toEqual([true, true, true, true]);
  });
  it("thins numbers that come within a third of an em: every k-th from the first", () => {
    // 16 px numbers need 16 * 1.35 = 21.6 px between centres; these stand 12 px apart
    const kept = keptLabels([0, 12, 24, 36, 48, 60], 16);
    expect(kept[0]).toBe(true);
    expect(kept.filter(Boolean).length).toBeLessThan(6);
    const at = [0, 12, 24, 36, 48, 60].filter((_, i) => kept[i]);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(21.6);
  });
  it("brings back a hidden end number that clears the visible ones", () => {
    const kept = keptLabels([0, 12, 24, 36, 48, 70], 16);
    expect(kept[5]).toBe(true);
  });
  it("is the same for a top-down axis (positions in any order)", () => {
    const a = keptLabels([0, 12, 24, 36, 48, 60], 16);
    const b = keptLabels([60, 48, 36, 24, 12, 0], 16);
    expect(b).toEqual([...a].reverse());
  });
  it("leaves a single number and a zero size alone", () => {
    expect(keptLabels([5], 16)).toEqual([true]);
    expect(keptLabels([0, 1], 0)).toEqual([true, true]);
  });
});
