// The Data filter side panel lists the text columns of a sheet (a CSV "Group", `metadata.text_columns`) and filters on
// them through the same entry the worksheet filter bar writes (lib/filterDraft), so the bar and the panel are one filter.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { droppedRows } from "../../../lib/rowstate";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import DataFilterPanel from "./DataFilterPanel";

const GROUP = ["S1", "S2", "S1", "S2", "S1", "S2"];
const sheet = (metadata: Record<string, unknown> = {}, extra: Partial<Dataset> = {}): Dataset => ({
  id: "d1", name: "rt.csv",
  data: { time: [10, 20, 30, 40, 50, 60], values: GROUP.map((_, i) => [i * 2]), labels: ["Monitor"], units: [""], metadata: { text_columns: { Group: GROUP }, ...metadata } },
  ...extra,
});
const ds = () => useApp.getState().datasets[0];

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "d1", dataFilterOpen: true, history: [], future: [] });
});

describe("DataFilterPanel text columns", () => {
  it("lists a text column and filters on it with the bar's own entry", () => {
    render(<DataFilterPanel />);
    expect(screen.getByText("Group (text)")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Group text"), { target: { value: "s1" } });
    expect(ds().filter).toEqual([{ col: -1, kind: "cond", op: "is", text: "s1", tname: "Group" }]);
    expect([...droppedRows(ds())].sort()).toEqual([1, 3, 5]);
    expect(screen.getByText(/showing 3 of 6 rows/)).toBeInTheDocument();
    expect(screen.getByText(/Group \(text\) is "s1"/)).toBeInTheDocument(); // the chip of the bar's filter
  });

  it("changes the test, and clearing the text removes the condition", () => {
    render(<DataFilterPanel />);
    fireEvent.change(screen.getByLabelText("Group text"), { target: { value: "S1" } });
    fireEvent.change(screen.getByLabelText("Group text test"), { target: { value: "isnt" } });
    expect(ds().filter).toEqual([{ col: -1, kind: "cond", op: "isnt", text: "S1", tname: "Group" }]);
    fireEvent.change(screen.getByLabelText("Group text"), { target: { value: "" } });
    expect(ds().filter ?? []).toEqual([]);
  });

  it("offers nothing for a sheet without text columns, and waits for a still-loading book", () => {
    useApp.setState({ datasets: [sheet({ text_columns: undefined })] });
    const { unmount } = render(<DataFilterPanel />);
    expect(screen.queryByText("Group (text)")).toBeNull();
    unmount();
    useApp.setState({ datasets: [sheet({}, { pending: { kind: "rows", loaded: 3, total: 6 } as never })] });
    render(<DataFilterPanel />);
    expect(screen.queryByLabelText("Group text")).toBeNull();
  });
});
