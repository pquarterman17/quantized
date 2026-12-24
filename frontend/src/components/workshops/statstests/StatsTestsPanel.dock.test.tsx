// The statistics tools are dock-capable: on a wide desk they open docked in the side column.

import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resetToolDockForTests } from "../../../store/toolDock";
import StatsTestsPanel from "./StatsTestsPanel";

const width = window.innerWidth;
beforeEach(() => {
  resetToolDockForTests();
  (window as { innerWidth: number }).innerWidth = 1920;
});
afterEach(() => {
  (window as { innerWidth: number }).innerWidth = width;
});

describe("Statistical tests on a wide desk", () => {
  it("opens docked, with a Float button to take it out", () => {
    render(<StatsTestsPanel />);
    expect(document.querySelector("[data-tool-window]")).toHaveAttribute("data-docked");
    expect(screen.getByRole("button", { name: /^Float / })).toBeInTheDocument();
  });
});
