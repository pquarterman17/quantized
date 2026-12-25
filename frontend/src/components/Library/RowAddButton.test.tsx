// The row "+": adds the row's data to the current graph, or says why not.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DatasetRow from "./DatasetRow";
import WorkbookRow from "./WorkbookRow";
import * as addToGraph from "../../lib/addToGraph";
import { hierarchyOf } from "../../lib/libraryMove";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { useToasts } from "../../store/toasts";

const ds = (id: string, workbookId?: string): Dataset => ({
  id,
  name: `${id}.csv`,
  data: { time: [0, 1], values: [[1], [2]], labels: ["Y"], units: [""], metadata: {} },
  ...(workbookId ? { workbookId } : {}),
});
const props = { active: false, selected: false, showReorder: false, canMoveUp: false, canMoveDown: false, onFilterTag: () => {} };

beforeEach(() => {
  useApp.setState({ datasets: [ds("a"), ds("b", "w"), ds("c", "w")], activeId: "a", selectedIds: [], plotWindows: [], focusedWindowId: null });
  useToasts.setState({ toasts: [] });
});

describe("row +", () => {
  it("adds the dataset without selecting, opening or dragging the row", () => {
    const add = vi.spyOn(addToGraph, "addToCurrentGraph").mockImplementation(() => {});
    const open = vi.fn();
    useApp.setState({ openFromLibrary: open });
    const { container } = render(<DatasetRow dataset={ds("b")} {...props} treeMode />);
    const plus = screen.getByRole("button", { name: "Add b.csv to current graph" });
    expect(plus).not.toHaveAttribute("aria-disabled");
    fireEvent.click(plus);
    fireEvent.doubleClick(plus);
    expect(add).toHaveBeenCalledWith(["b"]);
    expect(open).not.toHaveBeenCalled();
    expect(useApp.getState().selectedIds).toEqual([]);
    fireEvent.pointerDown(plus);
    expect(fireEvent.dragStart(container.querySelector(".qzk-ds")!)).toBe(false);
    add.mockRestore();
  });

  it("says why it cannot, and follows the current graph", async () => {
    render(<DatasetRow dataset={ds("a")} {...props} treeMode />);
    const plus = screen.getByRole("button", { name: "Add a.csv to current graph" });
    expect(plus).toHaveAttribute("aria-disabled", "true");
    expect(plus).toHaveAttribute("title", "Already on the graph.");
    fireEvent.click(plus);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual(["Already on the graph."]);
    useApp.setState({ activeId: "b" });
    await waitFor(() => expect(plus).not.toHaveAttribute("aria-disabled"));
  });

  it("does not call an empty workbook already plotted", () => {
    const workbooks = [{ id: "e", name: "Empty" }];
    const node = hierarchyOf({ folders: [], workbooks, datasets: useApp.getState().datasets }).byKey.get("workbook:e")!;
    render(<WorkbookRow node={node as never} depth={0} expanded={false} hasChildren={false} />);
    expect(screen.getByRole("button", { name: "Add Empty to current graph" })).toHaveAttribute("title", "There is no data here to add.");
  });

  it("adds every sheet of a workbook row", () => {
    const add = vi.spyOn(addToGraph, "addToCurrentGraph").mockImplementation(() => {});
    const workbooks = [{ id: "w", name: "Book" }];
    const node = hierarchyOf({ folders: [], workbooks, datasets: useApp.getState().datasets }).byKey.get("workbook:w")!;
    render(<WorkbookRow node={node as never} depth={0} expanded={false} hasChildren />);
    fireEvent.click(screen.getByRole("button", { name: "Add Book to current graph" }));
    expect(add).toHaveBeenCalledWith(["b", "c"]);
    add.mockRestore();
  });
});
