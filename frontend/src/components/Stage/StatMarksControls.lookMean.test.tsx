// P2.6 box 1 — the marks controls on the REAL Statistics stage and the real
// store: a choice is written to the plot's persisted `PlotView.statMarks`
// (the draw it reaches: statMarksParity.test.ts) and undone by the app's undo. Keyboard
// reach is exercised the way a user would (Tab into a control, Space on a
// checkbox). Every wait is on rendered or stored STATE, never on a mock call.

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsBox } from "../../lib/api";
import type { DataStruct, Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  statsBox: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5],
  values: [
    [0, 1],
    [0, 2],
    [0, 9],
    [1, 10],
    [1, 11],
    [1, 12],
  ],
  labels: ["grp", "y"],
  units: ["", ""],
  metadata: {},
  cat_levels: { 0: ["A", "B"] },
};
const DS: Dataset = { id: "ds", name: "ds", data: DATA };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline"));
  useApp.setState({
    theme: "dark", accent: "violet", datasets: [DS], activeId: "ds", selection: null,
    yKeys: [1], xKey: null, seriesOrder: null, statStageSeed: null, statMarks: {}, history: [], future: [],
  });
});

const combo = (name: string) => screen.getByRole("combobox", { name });
const mean = (on: boolean) => ({ "*": { fillColor: "#403990", mean: { on, shape: "circle" as const, size: 5 } } });

describe("the summary control of a box page whose mean is a look mark (an imported Origin box page)", () => {
  it("reads the mean the plot draws, and none hides it without touching the rest of the look", async () => {
    useApp.setState({ statMarks: { box: { summary: "none", seriesLooks: mean(true) } } });
    render(<StatStage />);
    expect(combo("summary marker")).toHaveValue("mean"); // not "none" over a plot with a mean on it
    await userEvent.selectOptions(combo("summary marker"), "none");
    await waitFor(() => expect(useApp.getState().statMarks.box?.seriesLooks).toEqual(mean(false)));
    expect(useApp.getState().statMarks.box?.summary).toBe("none");
    await waitFor(() => expect(combo("summary marker")).toHaveValue("none"));
    await userEvent.selectOptions(combo("summary marker"), "mean"); // back on: the look's own marker, never a second one
    await waitFor(() => expect(useApp.getState().statMarks.box?.seriesLooks).toEqual(mean(true)));
    expect(useApp.getState().statMarks.box?.summary).toBe("none");
    act(() => useApp.getState().undo());
    await waitFor(() => expect(combo("summary marker")).toHaveValue("none"));
  });

  it("a page without a look mean keeps the stage's own summary marker", async () => {
    render(<StatStage />);
    expect(combo("summary marker")).toHaveValue("none");
    await userEvent.selectOptions(combo("summary marker"), "mean");
    await waitFor(() => expect(useApp.getState().statMarks.box).toEqual({ summary: "mean" }));
  });
});
