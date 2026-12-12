// A channel bound as another series' error column is drawn as error bars (it is
// in hiddenChannels, so the legend skips it): the Channels list must say so
// instead of showing an unexplained checked series.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../../store/useApp";
import ChannelsCard from "./ChannelsCard";

const data = {
  time: [1, 2, 3], values: [[1, 0.1, 5], [2, 0.2, 6], [3, 0.3, 7]],
  labels: ["Current", "Current err", "Temp"], units: ["A", "A", "K"], metadata: {},
};

beforeEach(() => {
  useApp.setState({
    datasets: [{ id: "d1", name: "s", data }], activeId: "d1", folders: [],
    xKey: null, yKeys: null, errKeys: { 0: 1 }, hiddenChannels: [1],
  });
});

describe("Channels card, error columns", () => {
  it("lists a bound, hidden error column as error bars of its series, not a checked series", () => {
    render(<ChannelsCard active={useApp.getState().datasets[0]} />);
    const box = screen.getByRole("checkbox", { name: /Current err/ });
    expect(box).not.toBeChecked();
    expect(box.closest("label")).toHaveTextContent("error bars of Current");
    expect(screen.getByRole("checkbox", { name: "Current (A)" })).toBeChecked();
  });

  it("checking it draws the column as a curve too", () => {
    render(<ChannelsCard active={useApp.getState().datasets[0]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Current err/ }));
    expect(useApp.getState().hiddenChannels).toEqual([]);
  });
});
