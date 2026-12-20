// The legend row's menu says why a graph's only curve cannot be moved to another window, instead of offering it and
// refusing after the click (store/legendCurveMove.moveOrCopyCurve refuses it too).

import { render, screen } from "@testing-library/react";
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
  render(<LegendRowMenu menu={{ x: 10, y: 10, channel: plotted[0]!, i: 0 }} plotted={plotted} onClose={() => undefined} onRename={() => undefined} move={() => undefined} />);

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
