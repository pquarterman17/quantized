// The Quick figure builder and the Technique workspace carry the same `?` as
// every other window, and it lands on their own help topics.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { searchHelpItems } from "../../../lib/helpContent";
import { WINDOW_HELP_ITEMS } from "../../../lib/windowHelp";
import { useHelp } from "../../../store/help";
import { useApp } from "../../../store/useApp";
import QuickFigureBuilderWorkspace from "../quickfigurebuilder/QuickFigureBuilderWorkspace";
import TechniqueWorkspace from "./TechniqueWorkspace";

vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

beforeEach(() => {
  useHelp.setState({ open: false, query: "" });
  useApp.setState({
    datasets: [{ id: "g1", name: "a.csv", data: { time: [0, 1], values: [[1], [2]], labels: ["R"], units: [""], metadata: {} } }],
    activeId: "g1",
    quickFigureBuilderDatasetId: "g1",
  });
});

function pressHelp(name: string): string[] {
  fireEvent.click(screen.getByRole("button", { name }));
  expect(useHelp.getState().open).toBe(true);
  return searchHelpItems(WINDOW_HELP_ITEMS, useHelp.getState().query).map((h) => h.key);
}

describe("help buttons", () => {
  it("Quick Figure Builder opens its own topics", () => {
    render(<QuickFigureBuilderWorkspace />);
    expect(pressHelp("Help for Quick Figure Builder")).toContain("window-note.quick-figure-builder-roles");
  });

  it("Technique workspace opens its own topic", () => {
    render(<TechniqueWorkspace onClose={() => {}} />);
    expect(pressHelp("Help for Technique workspace")).toContain("window-note.technique-workspace-workflow");
  });
});
