import { describe, expect, it } from "vitest";

import { fitBar, type FitStep } from "./barFit";

const groups = [
  { id: "keep", width: 100 },
  { id: "view", width: 200, compact: 80 },
  { id: "measure", width: 50 },
  { id: "export", width: 100 },
];
const steps: FitStep[] = [{ id: "view", to: "compact" }, { id: "measure", to: "more" }, { id: "view", to: "more" }];
const at = (avail: number) => {
  const f = fitBar(avail, groups, steps, 40);
  return { compact: [...f.compact], more: [...f.more] };
};

describe("fitBar", () => {
  it("changes nothing while everything fits, exactly at the edge included", () => {
    expect(at(450)).toEqual({ compact: [], more: [] });
  });
  it("takes the steps in order, and only as many as it needs", () => {
    expect(at(449)).toEqual({ compact: ["view"], more: [] });
    // 100 + 80 + 100 + the 40 px More button
    expect(at(329)).toEqual({ compact: ["view"], more: ["measure"] });
    expect(at(319)).toEqual({ compact: ["view"], more: ["measure", "view"] });
  });
  it("never moves a group that has no step, however narrow", () => {
    const { more, compact } = at(10);
    expect([...more, ...compact]).not.toContain("keep");
    expect([...more, ...compact]).not.toContain("export");
  });
});
