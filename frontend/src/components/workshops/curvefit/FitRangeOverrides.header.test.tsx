// Acceptance pass 22, C2: the global fit header said "shared: X 0.5 – 3" when every series carried its own range. It says
// what is in force: the shared range, the shared range except the series with their own, or each series' own.
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FitRangeInput } from "../../../lib/analysisRangeRule";
import FitRangeOverrides, { rangeHeader } from "./FitRangeOverrides";
import { memberKey, type GlobalMember } from "./globalFitData";

describe("rangeHeader", () => {
  it("names the range in force", () => {
    expect(rangeHeader("X 0.5 – 3", [], 2)).toBe("Fit range per series (shared: X 0.5 – 3)");
    expect(rangeHeader("X 0.5 – 3", ["b.csv"], 2)).toBe("Fit range per series (shared: X 0.5 – 3, except b.csv)");
    expect(rangeHeader("X 0.5 – 3", ["a.csv", "b.csv"], 2)).toBe("Fit range per series (each series has its own range)");
  });
});

describe("the section's header follows the overrides", () => {
  const members = [{ label: "a.csv", datasetId: "a" }, { label: "b.csv", datasetId: "b" }] as unknown as GlobalMember[];
  const own = (input: FitRangeInput): FitRangeInput => input;
  const view = (overrides: Record<string, FitRangeInput>) => (
    <FitRangeOverrides members={members} sheetRows={() => 40} overrides={overrides} onChange={vi.fn()} shared="X 0.5 – 3" />
  );
  it("changes as a series gets its own range", () => {
    const first = render(view({}));
    expect(screen.getByText("Fit range per series (shared: X 0.5 – 3)")).toBeInTheDocument();
    first.rerender(view({ [memberKey(members[0])]: own({ rowRange: { from: 10, to: 29 } }) }));
    expect(screen.getByText("Fit range per series (shared: X 0.5 – 3, except a.csv)")).toBeInTheDocument();
    first.rerender(view({ [memberKey(members[0])]: own({ rowRange: { from: 10, to: 29 } }), [memberKey(members[1])]: own({ range: { lo: 1, hi: 2.5 } }) }));
    expect(screen.getByText("Fit range per series (each series has its own range)")).toBeInTheDocument();
  });
});
