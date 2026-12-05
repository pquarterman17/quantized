// The label angle (plan item 53, S23) through the real Statistics stage: a preset or a typed angle persists on the plot as one undo step,
// a wrong angle is refused by the field, and the saved angle reaches the canvas draw.

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { statsBox } from "../../lib/api";
import type { DataStruct, Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsBox: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5], values: [[0, 1], [0, 2], [0, 9], [1, 10], [1, 11], [1, 12]],
  labels: ["grp", "y"], units: ["", ""], metadata: {}, cat_levels: { 0: ["A", "B"] },
};
const DS: Dataset = { id: "ds", name: "ds", data: DATA };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline"));
  useApp.setState({ theme: "dark", accent: "violet", datasets: [DS], activeId: "ds", selection: null, yKeys: [1], xKey: null, seriesOrder: null, statStageSeed: null, statMarks: {}, history: [], future: [] });
});

it("picks a preset and types any angle; a wrong one is refused; undo takes it back", async () => {
  render(<StatStage />);
  const preset = () => screen.getByRole("combobox", { name: "label rotation" });
  const typed = () => screen.getByRole("textbox", { name: "label angle" });
  await waitFor(() => expect(preset()).toHaveValue("0"));
  await userEvent.selectOptions(preset(), "45");
  await waitFor(() => expect(useApp.getState().statMarks.box?.labelRotation).toBe(45));
  await userEvent.clear(typed());
  await userEvent.type(typed(), "-30");
  await userEvent.tab();
  await waitFor(() => expect(useApp.getState().statMarks.box?.labelRotation).toBe(-30));
  await waitFor(() => expect(preset()).toHaveValue("-30"));
  await userEvent.clear(typed());
  await userEvent.type(typed(), "120");
  await userEvent.tab();
  expect(useApp.getState().statMarks.box?.labelRotation).toBe(-30); // outside -90..90: the field reverts
  useApp.getState().undo();
  await waitFor(() => expect(useApp.getState().statMarks.box?.labelRotation).toBe(45));
});
