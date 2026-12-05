// Group brackets under a two-tier axis (plan item 53, S24) through the real Statistics stage: the checkbox appears only with a "then by"
// column, one click is one undo step, and the saved choice reaches the draw's axis style (the same flag the export posts).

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
  time: [0, 1, 2, 3, 4, 5, 6, 7], values: [[0, 0, 1], [0, 1, 2], [0, 0, 9], [0, 1, 10], [1, 0, 11], [1, 1, 12], [1, 0, 13], [1, 1, 14]],
  labels: ["lot", "wafer", "y"], units: ["", "", ""], metadata: {}, cat_levels: { 0: ["A", "B"], 1: ["w1", "w2"] },
};
const DS: Dataset = { id: "ds", name: "ds", data: DATA };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline"));
  useApp.setState({ theme: "dark", accent: "violet", datasets: [DS], activeId: "ds", selection: null, yKeys: [2], xKey: null, seriesOrder: null, statStageSeed: null, statMarks: {}, history: [], future: [] });
});

it("is offered with a then-by column, is one undo step, and is saved", async () => {
  render(<StatStage />);
  await userEvent.selectOptions(await screen.findByRole("combobox", { name: /group by/ }), "lot");
  expect(screen.queryByRole("checkbox", { name: /group brackets/ })).toBeNull(); // nothing nested yet: no control that does nothing
  await userEvent.selectOptions(await screen.findByRole("combobox", { name: /then by/ }), "wafer");
  const box = await screen.findByRole("checkbox", { name: /group brackets/ });
  expect(box).not.toBeChecked();
  await userEvent.click(box);
  await waitFor(() => expect(useApp.getState().statMarks.box?.tierBrackets).toBe(true));
  expect(box).toBeChecked();
  useApp.getState().undo();
  await waitFor(() => expect(useApp.getState().statMarks.box?.tierBrackets).toBeFalsy());
});
