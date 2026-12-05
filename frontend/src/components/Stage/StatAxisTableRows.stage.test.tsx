// The group table rows (plan item 53, S57) through the real Statistics stage: a row is checked (kept in table order), one undo step, the last
// one unchecked removes the key; a bar chart offers none.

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
  useApp.setState({ theme: "dark", accent: "violet", datasets: [DS], activeId: "ds", selection: null, yKeys: [1], xKey: null, seriesOrder: null, statStageSeed: null, statPicks: { mode: "box" }, statMarks: {}, history: [], future: [] });
});

it("checks rows in table order, removes the key with the last one, undo takes a step back", async () => {
  render(<StatStage />);
  const box = (name: string) => screen.getByRole("checkbox", { name });
  await userEvent.click(await screen.findByRole("checkbox", { name: "table SD" }));
  await waitFor(() => expect(useApp.getState().statMarks.box?.axisTable).toEqual(["sd"]));
  await userEvent.click(box("table n"));
  await waitFor(() => expect(useApp.getState().statMarks.box?.axisTable).toEqual(["n", "sd"])); // the table's own order
  await userEvent.click(box("table SD"));
  await userEvent.click(box("table n"));
  await waitFor(() => expect(useApp.getState().statMarks.box?.axisTable).toBeUndefined());
  useApp.getState().undo();
  await waitFor(() => expect(useApp.getState().statMarks.box?.axisTable).toEqual(["n"]));
});

it("a bar chart has no table rows", async () => {
  useApp.setState({ statPicks: { mode: "bar" } });
  render(<StatStage />);
  await screen.findByRole("textbox", { name: "bar width" });
  expect(screen.queryByRole("checkbox", { name: "table SD" })).toBeNull();
});
