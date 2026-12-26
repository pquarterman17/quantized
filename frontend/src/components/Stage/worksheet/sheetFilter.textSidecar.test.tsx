// U6, the real path: a CSV string column ("Group") is not a channel, it is a text sidecar (`metadata.text_columns`). The filter bar must
// offer it, name it in the saved condition, and `droppedRows` (the one mask: fits, export, plots, the grid) must read it. A book still
// loading holds a sample of its rows: a sidecar does not line up with it, so the condition waits (with its reason).
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { activeRowIndices, droppedRows } from "../../../lib/rowstate";
import { entryIssue } from "../../../lib/filterEngine";
import { FILTER_CONDITIONS, filterNeedsNewFile } from "../../../lib/workspaceValueGates";
import { featuresV046Rc3WouldDrop } from "../../../lib/workspaceForwardCompatV11";
import { parseWorkspace, serializeWorkspace } from "../../../lib/workspace";
import fixture from "../../../lib/__fixtures__/workspace/filter-0.46.0.dwk.json";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import Worksheet from "../Worksheet";
import { addCondition } from "./filterBarTestkit";

const GROUP = ["S1", "S2", "S1", "S2", "S1", "S2"];
const sheet = (extra: Partial<Dataset> = {}, metadata: Record<string, unknown> = {}): Dataset => ({
  id: "d1", name: "rt.csv",
  data: {
    time: [10, 20, 30, 40, 50, 60],
    values: GROUP.map((_, i) => [i, i * 2]),
    labels: ["Resistance", "Monitor"], units: ["", ""],
    metadata: { text_columns: { Group: GROUP }, ...metadata },
  },
  ...extra,
});
const ds = () => useApp.getState().datasets[0];
const dropped = () => [...droppedRows(ds())].sort((a, b) => a - b);
const VIEWPORT = { width: 1600, height: 900 };

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "d1", worksheetId: null, status: "", selection: null, history: [], future: [] });
});

describe("a text sidecar column in the worksheet filter", () => {
  it("is offered after the numbered columns, with the text tests", () => {
    render(<Worksheet />);
    fireEvent.click(screen.getByRole("button", { name: "Add condition" }));
    const options = [...screen.getByLabelText("filter column").querySelectorAll("option")].map((o) => o.textContent);
    expect(options.slice(-1)).toEqual(["Group (text)"]);
    expect(options).toContain("Resistance");
  });

  it("'Group is S1' (plots and fits) is saved by name and drops the S2 rows from the one mask", () => {
    render(<Worksheet />);
    addCondition("-2", "s1", "is", "saved");
    expect(ds().filter).toEqual([{ col: -1, kind: "cond", op: "is", text: "s1", tname: "Group" }]);
    expect(dropped()).toEqual([1, 3, 5]);
    expect(activeRowIndices(6, droppedRows(ds()))).toEqual([0, 2, 4]); // the rows a fit / export reads
    expect(screen.getByText(/Group \(text\) is "s1"/)).toBeInTheDocument();
    expect(screen.getByText(/Plots, fits and statistics use 3 of 6 rows/)).toBeInTheDocument();
  });

  it("'is not' keeps the others; 'contains' is case-insensitive", () => {
    render(<Worksheet />);
    addCondition("-2", "S1", "isnt", "saved");
    expect(dropped()).toEqual([0, 2, 4]);
    useApp.setState({ datasets: [{ ...ds(), filter: [{ col: -1, kind: "cond", op: "has", text: "s" , tname: "Group" }] }] });
    expect(dropped()).toEqual([]);
  });

  it("a still-loading (sampled) book does not evaluate it, and the chip says why", () => {
    // A pending book: the numbers are a 3-row sample while the sidecar holds the whole book's 6 cells (rows do not line up).
    const cond = [{ col: -1, kind: "cond" as const, op: "is" as const, text: "S1", tname: "Group" }];
    const full = sheet({ filter: cond, pending: { previewSampled: true } as Dataset["pending"] });
    const sample = { ...full, data: { ...full.data, time: [10, 30, 50], values: [[0, 0], [2, 4], [4, 8]] } };
    useApp.setState({ datasets: [sample] });
    expect(dropped()).toEqual([]);
    expect(entryIssue(ds(), ds().filter![0])).toMatch(/still loading/);
    useApp.setState({ datasets: [sheet({ filter: cond }, { preview_source_rows: [0, 1] })] });
    expect(dropped()).toEqual([]); // a sample marker in the data alone is enough
    useApp.setState({ datasets: [sheet({ filter: cond })] }); // the whole book has landed: the same condition now reads
    expect(dropped()).toEqual([1, 3, 5]);
  });

  it("a sidecar that is gone leaves the sheet whole, with a reason", () => {
    useApp.setState({ datasets: [{ ...sheet(), filter: [{ col: -1, kind: "cond", op: "is", text: "S1", tname: "Nope" }] }] });
    expect(dropped()).toEqual([]);
    expect(entryIssue(ds(), ds().filter![0])).toMatch(/gone/);
  });
});

describe("a saved text-sidecar condition in a .dwk", () => {
  const filter = [{ col: -1, kind: "cond" as const, op: "is" as const, text: "S1", tname: "Group" }];
  it("is a condition: gated at v11, and round-trips by name with the same rows", () => {
    expect(filterNeedsNewFile(filter)).toBe(true);
    const base = parseWorkspace(JSON.stringify(fixture), VIEWPORT);
    const text = serializeWorkspace({ ...base, datasets: [sheet({ filter })] });
    const out = JSON.parse(text) as { version: number };
    expect(out.version).toBe(11);
    expect(featuresV046Rc3WouldDrop(out)).toEqual([FILTER_CONDITIONS]);
    const back = parseWorkspace(text, VIEWPORT);
    expect(back.datasets[0].filter).toEqual(filter);
    expect([...droppedRows(back.datasets[0])].sort()).toEqual([1, 3, 5]);
  });
  it("a text sidecar test with a number operator or a column number is dropped on open, never half-read", () => {
    const base = parseWorkspace(JSON.stringify(fixture), VIEWPORT);
    const text = serializeWorkspace({ ...base, datasets: [sheet({ filter })] });
    const doc = JSON.parse(text) as { datasets: { filter: unknown[] }[] };
    doc.datasets[0].filter.push({ col: 0, kind: "cond", op: "is", text: "x", tname: "Group" }, { col: -1, kind: "cond", op: "gt", a: 1, tname: "Group" });
    expect(parseWorkspace(JSON.stringify(doc), VIEWPORT).datasets[0].filter).toEqual(filter);
  });
});
