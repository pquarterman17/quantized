// A range tool in a desktop window of its own: a press in it makes it the focused range tool.
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { openSecondWindow } from "../../../test/secondWindow";
import AnalysisRangeSection from "./AnalysisRangeSection";

const two = openSecondWindow();
afterEach(() => (cleanup(), two.close()));

describe("a range tool in a second window", () => {
  it("takes the focus on a press there", () => {
    const DS = { id: "d1", name: "a", data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} } };
    useApp.setState({ datasets: [DS], activeId: "d1", xKey: null, yKeys: [0] });
    two.host.dataset.toolWindow = "alpha";
    render(<AnalysisRangeSection toolId="alpha" active={DS} />, { container: two.host });
    seedAnalysisSelection("alpha", "tool-default");
    seedAnalysisSelection("beta", "tool-default");
    expect(useAnalysisSelection.getState().toolId).toBe("beta");
    fireEvent.mouseDown(two.host);
    expect(useAnalysisSelection.getState().toolId).toBe("alpha");
  });
});
