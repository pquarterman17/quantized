// The legend row's menu lists the curve's commands (GUI_REDESIGN_PLAN 3.3) and says why a graph's only curve cannot be moved to another window, instead of offering it and
// refusing after the click (store/legendCurveMove.moveOrCopyCurve refuses it too).

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../../store/useApp";
import LegendRowMenu from "./LegendRowMenu";

beforeEach(() => {
  useApp.setState({
    focusedWindowId: "w1",
    plotWindows: [
      { id: "w1", kind: "plot", datasetId: "d1", title: "One" },
      { id: "w2", kind: "plot", datasetId: "d2", title: "Two" },
    ] as never,
    hiddenChannels: [],
  });
});

const menu = (plotted: number[]) =>
  render(<LegendRowMenu menu={{ x: 10, y: 10, channel: plotted[0]!, i: 0 }} plotted={plotted} onClose={() => undefined} onRename={() => undefined} />);

describe("LegendRowMenu: Move to window", () => {
  it("is off, with the reason, for the graph's only curve; Copy stays", async () => {
    menu([0]);
    const move = await screen.findByRole("menuitem", { name: /Move to window/ });
    expect(move).toHaveAttribute("aria-disabled", "true");
    expect(move).toHaveAttribute("title", expect.stringMatching(/only curve.*copy it instead/));
    expect(screen.getByRole("menuitem", { name: /Copy to window/ })).not.toHaveAttribute("aria-disabled", "true");
  });
  it("is on when the graph has another curve", async () => {
    menu([0, 1]);
    expect(await screen.findByRole("menuitem", { name: /Move to window/ })).not.toHaveAttribute("aria-disabled", "true");
  });
});

describe("LegendRowMenu: the row's commands", () => {
  it("lists only the curve's commands, in order", () => {
    useApp.setState({ y2Keys: null });
    menu([0, 1]);
    const rows = [...document.querySelectorAll(".qzk-ctx-label")].map((e) => e.textContent);
    expect(rows).toEqual(["Rename…", "Hide", "Right Y axis", "Order", "Move to window", "Copy to window", "Move to a new legend", "Format curve…", "Help with plot series…"]);
  });

  it("Order ▸ Bring to front moves the curve to the top of the stack", () => {
    useApp.setState({ seriesOrder: null });
    menu([0, 1, 2]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Order" }));
    expect(screen.getByRole("menuitem", { name: "Send to back" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Bring to front" }));
    expect(useApp.getState().seriesOrder).toEqual([1, 2, 0]);
  });
});
