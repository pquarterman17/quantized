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

// The "?" opens a popover on its topic (redesign 6.6); "Full help" carries the same query into Help.
async function pressHelp(name: string): Promise<string[]> {
  fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.click(await screen.findByRole("button", { name: "Full help" }));
  expect(useHelp.getState().open).toBe(true);
  return searchHelpItems(WINDOW_HELP_ITEMS, useHelp.getState().query).map((h) => h.key);
}

describe("help buttons", () => {
  it("Quick Figure Builder opens its own topics", async () => {
    render(<QuickFigureBuilderWorkspace />);
    expect(await pressHelp("Help for Quick Figure Builder")).toContain("window-note.quick-figure-builder-roles");
  });

  it("Technique workspace opens its own topic", async () => {
    render(<TechniqueWorkspace onClose={() => {}} />);
    expect(await pressHelp("Help for Technique workspace")).toContain("window-note.technique-workspace-workflow");
  });
});
