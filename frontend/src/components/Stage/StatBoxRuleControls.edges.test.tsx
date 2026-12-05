// The box edges (plan item 53, S4) through the real Statistics stage: the choice persists sparse on the plot, says itself under the plot,
// reaches the backend, and a plot left alone keeps the quartiles.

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

it("picks the box edges, saves the pair sparse, says it under the plot and sends it", async () => {
  render(<StatStage />);
  const edges = () => screen.getByRole("combobox", { name: "box edges" });
  await waitFor(() => expect(edges()).toHaveValue("25:75"));
  expect(useApp.getState().statMarks.box?.boxRule).toBeUndefined();
  await userEvent.selectOptions(edges(), "10:90");
  await waitFor(() => expect(useApp.getState().statMarks.box?.boxRule).toEqual({ boxLo: 10, boxHi: 90 }));
  expect(await screen.findByTestId("stat-error-note")).toHaveTextContent("Box: 10th to 90th percentile.");
  await userEvent.selectOptions(screen.getByRole("combobox", { name: "box whisker rule" }), "range"); // the whisker choice keeps the edges
  await waitFor(() => expect(useApp.getState().statMarks.box?.boxRule).toEqual({ boxLo: 10, boxHi: 90, whisker: "range" }));
  await waitFor(() => expect(vi.mocked(statsBox).mock.calls.at(-1)?.[3]).toEqual({ boxLo: 10, boxHi: 90, whisker: "range" }));
  await userEvent.selectOptions(edges(), "25:75");
  await userEvent.selectOptions(screen.getByRole("combobox", { name: "box whisker rule" }), "iqr");
  await waitFor(() => expect(useApp.getState().statMarks.box?.boxRule).toBeUndefined());
});
