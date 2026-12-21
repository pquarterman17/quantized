// The Baseline row held two long selects, so the second dropped under the label in a
// narrow window. The wave choice is its own row, with short option text.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ForceSteps from "./ForceSteps";
import type { ForceState } from "./useForceCurve";

const g = { s: { layout: "trace", baseline: "auto", baselineWave: "auto", zDirection: "auto", contact: "crossing", model: "none", turnRow: "" }, set: () => {} } as unknown as ForceState;

describe("ForceSteps", () => {
  it("puts the baseline wave choice on its own row", () => {
    render(<ForceSteps g={g} />);
    const baseline = screen.getByLabelText("Baseline").parentElement!;
    const wave = screen.getByLabelText("Baseline wave");
    expect(baseline.contains(wave)).toBe(false);
    expect(wave.closest("div")!.previousElementSibling?.textContent).toBe("If the line fails");
  });
});
