// The quick examples in Sample data (moved there from the empty Library, GUI
// redesign 6.3). Same behaviour as before: one load, one undo step, never over
// existing data.

import { act, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { loadFirstRunExample } from "../../../store/firstRunExample";
import { useApp } from "../../../store/useApp";
import SampleGallery from "./SampleGallery";

const noop = () => {};

beforeEach(() => {
  useApp.setState({ datasets: [], activeId: null, stageTab: "plot", groupKey: null });
});

describe("Sample data quick examples", () => {
  it.each([
    ["Plot a curve", "example-1d-signal.csv", "plot", null],
    ["Compare groups", "example-grouped-lots.csv", "plot", 1],
    ["Inspect a map", "example-2d-map.csv", "map", null],
  ] as const)("loads the %s example into its useful first view", async (button, name, stageTab, groupKey) => {
    render(<SampleGallery onClose={noop} />);
    screen.getByRole("button", { name: button }).click();
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(1));
    const state = useApp.getState();
    expect(state.datasets[0].name).toBe(name);
    expect(state.stageTab).toBe(stageTab);
    expect(state.groupKey).toBe(groupKey);
  });

  it("the grouped example plots the measurement, not the group column as a flat line", async () => {
    render(<SampleGallery onClose={noop} />);
    screen.getByRole("button", { name: "Compare groups" }).click();
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(1));
    expect(useApp.getState().yKeys).toEqual([0]);
    expect(useApp.getState().datasets[0].data.labels[1]).toBe("Lot"); // the group column (index 1) is not among the Y channels
  });

  it("a double-click loads ONE example, not two", async () => {
    // Both clicks are dispatched before React can re-render Home away (a
    // standalone render never unmounts at all), so only the handler's own
    // "Library already has data" check stands between them.
    render(<SampleGallery onClose={noop} />);
    const button = screen.getByRole("button", { name: "Plot a curve" });
    button.click();
    button.click();
    await waitFor(() => expect(useApp.getState().datasets.length).toBeGreaterThan(0));
    await act(() => new Promise((r) => setTimeout(r, 20))); // let any second load land
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("never lands an example on top of data already in the Library", async () => {
    const mine = { id: "ds-mine", name: "mine.csv", data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} } };
    useApp.setState({ datasets: [mine], activeId: mine.id });
    render(<SampleGallery onClose={noop} />);
    expect(screen.queryByRole("button", { name: "Compare groups" })).toBeNull();
    loadFirstRunExample("grouped");
    const s = useApp.getState();
    expect(s.datasets.map((d) => d.id)).toEqual(["ds-mine"]);
    expect(s.activeId).toBe("ds-mine");
    expect(s.groupKey).toBeNull();
  });

  it("loading the grouped example is ONE undo step (grouping included)", async () => {
    useApp.setState({ history: [], future: [] });
    render(<SampleGallery onClose={noop} />);
    screen.getByRole("button", { name: "Compare groups" }).click();
    await waitFor(() => expect(useApp.getState().groupKey).toBe(1));
    expect(useApp.getState().history).toHaveLength(1);
    act(() => useApp.getState().undo());
    expect(useApp.getState().datasets).toEqual([]);
    expect(useApp.getState().groupKey).toBeNull();
  });

  it("keeps the example's own notation in the status line", async () => {
    render(<SampleGallery onClose={noop} />);
    screen.getByRole("button", { name: "Inspect a map" }).click();
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(1));
    expect(useApp.getState().status).toContain("2-D");
  });

  it("labels the example buttons as one group for assistive tech", () => {
    render(<SampleGallery onClose={noop} />);
    const group = screen.getByRole("group", { name: "Quick examples" });
    expect(within(group).getAllByRole("button")).toHaveLength(3);
  });
});
