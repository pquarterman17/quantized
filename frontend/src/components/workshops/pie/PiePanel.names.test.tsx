// The Pie window names its slices after the sheet, for the three shapes a CSV
// import makes (the datasets below are what `io/delimited.py` returns for
// `soil,amount,other`, `run,soil,amount` and `run,amount,other` files, dumped
// from the importer): a text FIRST column (a categorical channel), a text column
// that is NOT the first (kept beside the channels) and only numbers. The preview
// body and the Export body carry the same names, and two rows with one name keep
// separate styles.

import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import PiePanel from "./PiePanel";

const http = vi.hoisted(() => ({ postJSON: vi.fn(), postDownload: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../../../lib/api/http", async (orig) => ({ ...(await orig<typeof import("../../../lib/api/http")>()), ...http }));
vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title}>{children}</section>,
}));

const TEXT_FIRST: Dataset = {
  id: "a", name: "a.csv",
  data: { time: [1, 2, 3, 4], labels: ["amount", "other", "soil"], units: ["", "", ""], values: [[69, 3, 0], [45, 5, 1], [18, 8, 2], [2, 1, 3]], cat_levels: { 2: ["alpha", "beta", "gamma", "delta"] }, metadata: { x_column_name: "Sample Index" } },
};
const TEXT_LATER: Dataset = {
  id: "b", name: "b.csv",
  data: { time: [1, 2, 3, 4], labels: ["amount"], units: [""], values: [[69], [45], [18], [2]], metadata: { x_column_name: "run", text_columns: { soil: ["alpha", "beta", "gamma", "beta"] } } },
};
const NUMBERS: Dataset = {
  id: "c", name: "c.csv",
  data: { time: [1, 2, 3, 4], labels: ["amount", "other"], units: ["", ""], values: [[69, 3], [45, 5], [18, 8], [2, 1]], metadata: { x_column_name: "run" } },
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  http.postJSON.mockReset().mockResolvedValue({ image: "iVBORw0KGgo=", wedges: [] });
  http.postDownload.mockClear();
  useApp.setState({ pie: undefined, history: [], future: [] });
});
afterEach(() => vi.useRealTimers());

async function show(ds: Dataset) {
  useApp.setState({ datasets: [ds], activeId: ds.id });
  render(<PiePanel />);
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
  await screen.findByAltText("Pie chart preview");
}
const previewBody = () => http.postJSON.mock.calls.at(-1)![1] as Record<string, unknown>;
async function exported() {
  fireEvent.click(screen.getByRole("button", { name: "Export" }));
  await waitFor(() => expect(http.postDownload.mock.calls.length).toBe(1));
  return http.postDownload.mock.calls[0][1] as Record<string, unknown>;
}

describe("Pie window slice names", () => {
  it("a text first column: Labels starts on it and shows its names", async () => {
    await show(TEXT_FIRST);
    expect(previewBody().labels).toEqual(["alpha", "beta", "gamma", "delta"]);
    expect(previewBody().rings).toEqual([[69, 45, 18, 2]]); // the amounts, not the codes of the category
    expect(screen.getByLabelText("Labels")).toHaveValue("2");
    expect((await exported()).labels).toEqual(["alpha", "beta", "gamma", "delta"]);
  });

  it("a text column that is not the first: offered by name, started on, names in the body", async () => {
    await show(TEXT_LATER);
    const options = [...screen.getByLabelText("Labels").querySelectorAll("option")].map((o) => o.textContent);
    expect(options).toEqual(["run", "amount", "soil"]);
    expect(previewBody().labels).toEqual(["alpha", "beta", "gamma", "beta"]);
    expect((await exported()).labels).toEqual(["alpha", "beta", "gamma", "beta"]);
  });

  it("picking the text column by hand gives its names, never codes", async () => {
    await show(NUMBERS);
    expect(previewBody().labels).toEqual(["1", "2", "3", "4"]); // only numbers: the rows, as before
    useApp.setState({ datasets: [TEXT_FIRST], activeId: "a" });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    fireEvent.change(screen.getByLabelText("Labels"), { target: { value: "-1" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(previewBody().labels).toEqual(["1", "2", "3", "4"]);
    fireEvent.change(screen.getByLabelText("Labels"), { target: { value: "2" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(previewBody().labels).toEqual(["alpha", "beta", "gamma", "delta"]);
  });

  it("only numbers: the row numbers, in both bodies", async () => {
    await show(NUMBERS);
    expect(screen.getByLabelText("Labels")).toHaveValue("-1");
    expect((await exported()).labels).toEqual(["1", "2", "3", "4"]);
  });

  it("two rows with one name keep two slices and separate styles", async () => {
    useApp.setState({ pie: { slices: { beta: { pull: 10 }, "beta#2": { pull: 30 } } } });
    await show(TEXT_LATER);
    expect(previewBody().labels).toEqual(["alpha", "beta", "gamma", "beta"]);
    expect(previewBody().pull).toEqual([0, 0.1, 0, 0.3]);
  });
});
