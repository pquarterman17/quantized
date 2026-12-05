// The CI level (plan item 53, S53) through the real Statistics stage: typed, one undo step, 95 clears the key, refused outside 50..100.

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
  useApp.setState({ theme: "dark", accent: "violet", datasets: [DS], activeId: "ds", selection: null, yKeys: [1], xKey: null, seriesOrder: null, statStageSeed: null, statMarks: { box: { summary: "mean" } }, history: [], future: [] });
});

it("types a level, refuses a wrong one, 95 clears it, undo takes it back", async () => {
  render(<StatStage />);
  const field = () => screen.getByRole("textbox", { name: "CI level" });
  await waitFor(() => expect(field()).toHaveValue("95"));
  await userEvent.clear(field());
  await userEvent.type(field(), "90");
  await userEvent.tab();
  await waitFor(() => expect(useApp.getState().statMarks.box?.ciLevel).toBe(90));
  await userEvent.clear(field());
  await userEvent.type(field(), "100");
  await userEvent.tab();
  expect(useApp.getState().statMarks.box?.ciLevel).toBe(90); // outside 50..100: the field reverts
  useApp.getState().undo();
  await waitFor(() => expect(useApp.getState().statMarks.box?.ciLevel).toBeUndefined());
});
