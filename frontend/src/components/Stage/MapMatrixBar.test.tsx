// Plan item 58 (S75, W37, W38, W40): the matrix bar on the Map tab says where a matrix stands against its worksheet (current, changed,
// gone), updates it from the menu, and shows the sheet tabs of the matrices of one book.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../../lib/types";
import { mapFromRange } from "../../store/matrixActions";
import { useApp } from "../../store/useApp";
import MapMatrixBar from "./MapMatrixBar";

const sheet = (): Dataset => ({
  id: "src", name: "Scan.csv",
  data: { time: [0.5, 1.5, 2.5], values: [0, 1, 2].map((r) => [0, 1].map((c) => 10 * (r + 1) + c)), labels: ["5", "6"], units: ["", ""], metadata: { x_column_name: "Y" } },
});
const make = (): string => {
  const id = mapFromRange({ datasetId: "src", rows: [0, 1, 2], cols: [0, 1], across: { kind: "label", field: "name" }, down: { kind: "column", col: -1 }, transposed: false });
  if (id === false) throw new Error(useApp.getState().status);
  return id;
};
beforeEach(() => {
  useApp.setState({ datasets: [sheet()], history: [], future: [], activeId: null, status: "" });
});
const standing = (): string => screen.getByRole("status").getAttribute("data-matrix-standing") ?? "";
const openMenu = (): void => { fireEvent.click(screen.getByRole("button", { name: /Matrix/ })); };

describe("the matrix bar", () => {
  it("says the matrix is current, then changed after the worksheet is edited, and Update brings it back", async () => {
    const id = make();
    render(<MapMatrixBar datasetId={id} tabs />);
    expect(standing()).toBe("current");
    act(() => { useApp.getState().setCellValue("src", 1, 1, 99); });
    expect(standing()).toBe("changed");
    expect(screen.getByRole("status")).toHaveTextContent("changed since this matrix was made");
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: /Update from the worksheet/ }));
    await waitFor(() => expect(standing()).toBe("current"));
    expect(useApp.getState().status).toContain("1 cell of 6 changed");
  });

  it("says the source is gone, and disables Update with that reason", async () => {
    const id = make();
    act(() => useApp.setState((s) => ({ datasets: s.datasets.filter((d) => d.id !== "src") })));
    render(<MapMatrixBar datasetId={id} tabs />);
    expect(standing()).toBe("gone");
    expect(screen.getByRole("status")).toHaveTextContent("no longer exists");
    openMenu();
    const item = await screen.findByRole("menuitem", { name: /Update from the worksheet/ });
    expect(item).toHaveAttribute("aria-disabled", "true");
    expect(item).toHaveAttribute("title", expect.stringContaining("no longer exists"));
  });

  it("a matrix with no recorded source says so on the disabled Update, and Set X and Y is still there", async () => {
    const id = make();
    act(() => useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, data: { ...d.data, metadata: Object.fromEntries(Object.entries(d.data.metadata).filter(([k]) => k !== "matrix_source")) } } : d)) })));
    render(<MapMatrixBar datasetId={id} tabs />);
    openMenu();
    expect(await screen.findByRole("menuitem", { name: /Update from the worksheet/ })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: /Set X and Y/ })).not.toHaveAttribute("aria-disabled", "true");
  });

  it("shows tabs for the matrices of one book, and none on a map window", () => {
    const a = make();
    const b = make();
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === a || d.id === b ? { ...d, workbookId: "wb1" } : d)) }));
    const { unmount } = render(<MapMatrixBar datasetId={a} tabs />);
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("tab")[1]!);
    expect(useApp.getState().activeId).toBe(b);
    unmount();
    render(<MapMatrixBar datasetId={a} tabs={false} />);
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });

  it("renders nothing for a plain worksheet", () => {
    const { container } = render(<MapMatrixBar datasetId="src" tabs />);
    expect(container).toBeEmptyDOMElement();
  });
});
