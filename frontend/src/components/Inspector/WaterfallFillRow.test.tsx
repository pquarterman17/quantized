// "Fill under the curves" through the real Channels card: off by default, undone in one step, disabled with the reason where the view
// cannot take it, and an idle waterfall says what to do first.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import ChannelsCard from "./ChannelsCard";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";

const dataset: Dataset = {
  id: "d1",
  name: "run",
  data: { time: [0, 1, 2], values: [[1, 10], [2, 20], [3, 30]], labels: ["A", "B"], units: ["", ""], metadata: {} },
};
const box = () => screen.getByRole("checkbox", { name: "Fill under the curves" }) as HTMLInputElement;

beforeEach(() => {
  useApp.setState({ xKey: null, yKeys: null, y2Keys: null, errKeys: {}, waterfall: 0, waterfallDx: 0, waterfallFill: undefined, seriesStyles: {}, history: [], future: [], groupKey: null, facetKey: null });
});

describe("Fill under the curves", () => {
  it("is off by default, switches on in one undo step and says what is missing when nothing is stacked", () => {
    render(<ChannelsCard active={dataset} />);
    expect(box().checked).toBe(false);
    expect(screen.getByText(/Nothing is stacked yet/)).toBeTruthy();
    fireEvent.click(box());
    expect(useApp.getState().waterfallFill).toBe(true);
    useApp.getState().undo();
    expect(useApp.getState().waterfallFill).toBeUndefined(); // off is absent from the file
  });

  it("is disabled with the reason for a curve it cannot paint in this order", () => {
    useApp.setState({ datasets: [dataset], activeId: "d1", waterfall: 0.3, seriesStyles: { 1: { bars: true } } });
    render(<ChannelsCard active={dataset} />);
    expect(box().disabled).toBe(true);
    expect(screen.getByText(/Not available: bars, histograms and stacks/)).toBeTruthy();
  });

  it("a stacked waterfall takes it", () => {
    useApp.setState({ waterfall: 0.3 });
    render(<ChannelsCard active={dataset} />);
    expect(box().disabled).toBe(false);
    expect(screen.queryByText(/Nothing is stacked/)).toBeNull();
  });
});
