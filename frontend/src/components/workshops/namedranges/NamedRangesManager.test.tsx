import { act, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { defineNamedRange } from "../../../store/namedRanges";
import "../../../store/rangeLinkSync"; // registers the plot / analysis-input dependants
import { useApp } from "../../../store/useApp";
import NamedRangesManager from "./NamedRangesManager";

vi.mock("../../overlays/ToolWindowFrame", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

describe("NamedRangesManager", () => {
  it("recounts 'Used by' when a plot starts following a range while it is open", () => {
    const data = { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["y"], units: [""], metadata: {} };
    useApp.setState({ datasets: [{ id: "d", name: "d", data }], activeId: "d", namedRanges: [], rowRange: undefined });
    const made = defineNamedRange({ name: "peak", scope: "sheet", datasetId: "d", cols: [0], rows: null });
    if (!made.ok) throw new Error(made.reason);
    render(<NamedRangesManager onClose={() => undefined} />);
    const cells = () => within(screen.getAllByRole("row")[1]!).getAllByRole("cell").map((c) => c.textContent);
    const before = cells();
    act(() => useApp.setState({ rowRange: { from: 0, to: 1, named: made.id } as never }));
    expect(cells()).not.toEqual(before);
  });
});
