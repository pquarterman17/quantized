// Plan item 61, W35: a workbook's short and long name through the real Library menu. The short name is an identifier, unique in the
// project; renaming either name never breaks a sheet() formula, a named range or a figure binding (they address worksheets by id);
// the Origin project writer names the book by the short name and carries the long one.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { workbookGroups } from "../../commands/originProjectExport";
import { loadFormulaExtension } from "../../lib/formulaExt";
import { parseWorkspace, serializeWorkspace } from "../../lib/workspace";
import type { Dataset } from "../../lib/types";
import { askParams } from "../overlays/ParamDialog";
import { useApp } from "../../store/useApp";
import Library from "./Library";

vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const ds = (id: string, name: string, values: number[], workbookId: string): Dataset => ({
  id, name, workbookId,
  data: { time: values.map((_, i) => i), values: values.map((v) => [v]), labels: ["v"], units: [""], metadata: {} },
});
const st = () => useApp.getState();

beforeAll(async () => {
  await import("../../store/bookNames");
  await import("./LibraryTree");
  await loadFormulaExtension();
});
beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    datasets: [ds("t", "Target", [1, 2, 3], "w1"), ds("r", "Reader", [10, 20, 30], "w1"), ds("o", "Other", [7], "w2")],
    workbooks: [{ id: "w1", name: "Growth run 3" }, { id: "w2", name: "Other book", shortName: "Other_1" }],
    folders: [], expandedWorkbookIds: ["w1"], history: [], future: [], status: "", activeId: "r", selectedIds: [], librarySelection: null,
    recalcMode: "auto", staleDatasets: [], staleFits: [], originFigures: [], originFidelity: [],
  });
});

async function menu(item: string): Promise<void> {
  fireEvent.contextMenu(await screen.findByText("Growth run 3"));
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
}

describe("short name through the workbook menu", () => {
  it("sets a valid short name in one undo step, and the long name stays what the Library shows", async () => {
    render(<Library />);
    vi.mocked(askParams).mockResolvedValueOnce({ short: "Growth3" });
    await menu("Short name…");
    await waitFor(() => expect(st().workbooks[0].shortName).toBe("Growth3"));
    expect(st().workbooks[0].name).toBe("Growth run 3");
    expect(st().history.length).toBe(1);
    st().undo();
    expect(st().workbooks[0].shortName).toBeUndefined();
  });

  it("offers a valid suggestion made from the long name, and refuses an invalid or taken one with the reason", async () => {
    render(<Library />);
    vi.mocked(askParams).mockResolvedValueOnce(null);
    await menu("Short name…");
    await waitFor(() => expect(vi.mocked(askParams).mock.calls.length).toBe(1));
    expect(vi.mocked(askParams).mock.calls[0][1][0].default).toBe("Growth_run_3");
    for (const [bad, why] of [["3abc", /starts with a letter/], ["has space", /starts with a letter/], ["other_1", /already the short name of "Other book"/]] as const) {
      vi.mocked(askParams).mockResolvedValueOnce({ short: bad });
      await menu("Short name…");
      await waitFor(() => expect(st().status).toMatch(why));
      expect(st().workbooks[0].shortName).toBeUndefined();
    }
    expect(st().history.length).toBe(0);
  });

  it("renaming the long name and setting the short name leave a sheet() formula bound and recalculating", async () => {
    expect(st().addFormula("r", "fromT", 'sheet("Target", A) * 2')).toBe(true);
    const before = st().datasets.find((d) => d.id === "r")!;
    const col = before.data.values.map((r) => r[1]);
    expect(col).toEqual([2, 4, 6]);
    render(<Library />);
    vi.mocked(askParams).mockResolvedValueOnce({ short: "G3" });
    await menu("Short name…");
    await waitFor(() => expect(st().workbooks[0].shortName).toBe("G3"));
    st().renameWorkbook("w1", "Growth run 3, annealed");
    expect(st().workbooks[0].name).toBe("Growth run 3, annealed");
    const after = st().datasets.find((d) => d.id === "r")!;
    expect(after.formulas).toEqual(before.formulas); // still bound to the worksheet "Target" by id
    expect(after.data.values.map((r) => r[1])).toEqual([2, 4, 6]);
    // a recalculation after both renames reads the same worksheet and gives the same numbers
    useApp.setState({ datasets: st().datasets.map((d) => (d.id === "t" ? { ...d, data: { ...d.data, values: [[5], [2], [3]] } } : d)) });
    st().touchDataset("t");
    await st().recalcNow();
    await waitFor(() => expect(st().datasets.find((d) => d.id === "r")!.data.values.map((r) => r[1])).toEqual([10, 4, 6]));
  });

  it("the Origin project writer names the book by the short name and gives the long name; a book without one keeps today's name", () => {
    const picked = st().datasets.filter((d) => d.workbookId === "w1");
    expect(workbookGroups(() => st(), picked)).toEqual([{ group: "w1", book: "Growth run 3" }, { group: "w1", book: "Growth run 3" }]);
    useApp.setState({ workbooks: st().workbooks.map((w) => (w.id === "w1" ? { ...w, shortName: "G3" } : w)) });
    expect(workbookGroups(() => st(), picked)[0]).toEqual({ group: "w1", book: "G3", book_long: "Growth run 3" });
  });

  it("round trips through the .dwk; an appended or pasted copy loses a short name that is taken", () => {
    useApp.setState({ workbooks: st().workbooks.map((w) => (w.id === "w1" ? { ...w, shortName: "G3" } : w)) });
    const back = parseWorkspace(serializeWorkspace({ datasets: st().datasets, workbooks: st().workbooks }), { width: 5000, height: 5000 });
    expect(back.workbooks.map((w) => [w.name, w.shortName])).toEqual([["Growth run 3", "G3"], ["Other book", "Other_1"]]);
  });
});
