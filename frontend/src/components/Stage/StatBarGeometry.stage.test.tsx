// The bar width and gap (plan item 53, S58) through the real Statistics stage: typed in the bar mode's controls, kept, cleared by typing the
// default, one undo step, refused outside the range.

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
  useApp.setState({ theme: "dark", accent: "violet", datasets: [DS], activeId: "ds", selection: null, yKeys: [1], xKey: null, seriesOrder: null, statStageSeed: null, statPicks: { mode: "bar" }, statMarks: {}, history: [], future: [] });
});

it("types a width and a gap; the defaults clear them; undo takes one step back", async () => {
  render(<StatStage />);
  const width = () => screen.getByRole("textbox", { name: "bar width" });
  const gap = () => screen.getByRole("textbox", { name: "bar gap" });
  await waitFor(() => expect(width()).toHaveValue("80"));
  expect(gap()).toHaveValue("15");
  await userEvent.clear(width());
  await userEvent.type(width(), "60");
  await userEvent.tab();
  await waitFor(() => expect(useApp.getState().statMarks.bar?.barWidth).toBe(60));
  await userEvent.clear(gap());
  await userEvent.type(gap(), "0");
  await userEvent.tab();
  await waitFor(() => expect(useApp.getState().statMarks.bar?.barGap).toBe(0));
  await userEvent.clear(width());
  await userEvent.type(width(), "5");
  await userEvent.tab();
  expect(useApp.getState().statMarks.bar?.barWidth).toBe(60); // below 10: the field reverts
  await userEvent.clear(width());
  await userEvent.type(width(), "80");
  await userEvent.tab();
  await waitFor(() => expect(useApp.getState().statMarks.bar?.barWidth).toBeUndefined());
  useApp.getState().undo();
  await waitFor(() => expect(useApp.getState().statMarks.bar?.barWidth).toBe(60));
  expect(useApp.getState().statMarks.bar?.barGap).toBe(0);
});
