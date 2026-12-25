// The look of a Stat Stage box through the real stage (plan item 53, part A): a double-click on a box opens "Box look" for that group (and
// hits what is drawn: a diamond's corner and the gap beside a narrowed box miss), a field is changed, OK applies it as ONE undo step on the
// box mode's marks, "all groups" is the key `*` (a level really called `*` has its own key), and the gap and the pitch are the plot's.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { normalizeBoxLooks } from "../../../lib/boxLook";
import { defaultPlotView } from "../../../lib/plotview";
import { resolveStatMarks } from "../../../lib/statMarks";
import { boxStatsClient } from "../../../lib/statstage";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import { boxLabelAt } from "../../Stage/statBoxHit";
import { plotRect, type StatDrawData } from "../../Stage/statRender";
import StatStagePlot from "../../Stage/StatStagePlot";
import FigureDialogs from "./FigureDialogs";

vi.mock("../../Stage/statRender", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../Stage/statRender")>();
  return { ...real, draw: () => undefined };
});

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const values = (k: number): number[] => Array.from({ length: 21 }, (_, i) => k * 10 + i);
const boxes = ["*", "B"].map((label, k) => boxStatsClient(values(k), 1.5, label));
const draw = (marks?: ReturnType<typeof resolveStatMarks>): Extract<StatDrawData, { mode: "box" }> => ({ mode: "box", boxes, valueLabel: "v", groupLabel: "g", ...(marks ? { marks } : {}) });
const looks = () => normalizeBoxLooks(useApp.getState().statMarks.box?.seriesLooks);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), statMarks: {}, statPicks: {}, history: [], future: [] });
});

/** Pixel of the first box's quartile-box centre in the 600 x 400 frame jsdom gives the canvas host. */
function centre(d: StatDrawData, label: string): { x: number; y: number } {
  const rect = plotRect(600, 400, d);
  for (let x = rect.x; x < rect.x + rect.w; x += 2) for (let y = rect.y; y < rect.y + rect.h; y += 2) if (boxLabelAt(d, 600, 400, x, y) === label) return { x, y };
  throw new Error(`no box ${label}`);
}

const field = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const commit = (label: string, value: string) => {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

describe("hitting what is drawn", () => {
  it("hits the box and its whisker, not the blank plot, and follows the width and the style", () => {
    const plain = draw();
    const at = centre(plain, "B");
    expect(boxLabelAt(plain, 600, 400, 2, 2)).toBeNull();
    const rect = plotRect(600, 400, plain);
    const narrow = draw(resolveStatMarks("box", { seriesLooks: { B: { width: 10 } } }));
    expect(boxLabelAt(plain, 600, 400, at.x + 20, at.y)).toBe("B"); // inside the default 60 % box
    expect(boxLabelAt(narrow, 600, 400, at.x + 20, at.y)).toBeNull(); // the narrowed box no longer reaches there
    expect(rect.w).toBeGreaterThan(100);
  });
});

describe("Box look popup", () => {
  it("a double-click on a box of a flat plot opens the look of that group", async () => {
    const d = draw();
    render(<StatStagePlot draw={d} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} />);
    const host = document.querySelector("canvas")!.parentElement as HTMLElement;
    fireEvent.doubleClick(host, { clientX: 1, clientY: 1 });
    expect(useFigureDialog.getState().open).toBeNull();
    const at = centre(d, "B");
    fireEvent.doubleClick(host, { clientX: at.x, clientY: at.y });
    await waitFor(() => expect(useFigureDialog.getState().open).toEqual({ kind: "statBox", label: "B" }));
  });

  it("the first click of the double-click selected every row (the groups share them): the popup drops that selection", async () => {
    const d = draw();
    const clear = vi.fn();
    const sel = { clear, select: vi.fn(), decorate: undefined, decorateFacets: undefined } as never;
    render(<StatStagePlot draw={d} drawFacets={null} theme="dark" accent="violet" sel={sel} right={0} />);
    const host = document.querySelector("canvas")!.parentElement as HTMLElement;
    fireEvent.doubleClick(host, { clientX: 1, clientY: 1 }); // blank plot: nothing opens, nothing is cleared
    expect(clear).not.toHaveBeenCalled();
    const at = centre(d, "B");
    fireEvent.doubleClick(host, { clientX: at.x, clientY: at.y });
    await waitFor(() => expect(useFigureDialog.getState().open).toEqual({ kind: "statBox", label: "B" }));
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("edits the group, OK is one undo step, and nothing is saved before OK", () => {
    useFigureDialog.setState({ open: { kind: "statBox", label: "B" } });
    render(<FigureDialogs />);
    expect(screen.getByRole("dialog", { name: "Box look" })).toBeInTheDocument();
    field("Box style", "notched");
    fireEvent.change(screen.getByLabelText("Fill colour"), { target: { value: "#112233" } });
    commit("Border width", "3");
    fireEvent.click(screen.getByRole("tab", { name: "Marks" }));
    fireEvent.click(screen.getByLabelText("Mean on"));
    expect(looks()).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(looks()).toEqual({ B: { style: "notched", fillColor: "#112233", edgeWidth: 3, mean: { on: true } } });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(looks()).toBeUndefined();
  });

  it("a group whose mean is the page's (the all-groups look) reads it on, and switching it off is the group's own", () => {
    useApp.setState({ statMarks: { box: { seriesLooks: { "*": { mean: { on: true, shape: "circle", size: 5 } } } } } });
    useFigureDialog.setState({ open: { kind: "statBox", label: "B" } });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Marks" }));
    expect(screen.getByLabelText("Mean on")).toBeChecked(); // inherited from "all groups", as the plot draws it
    fireEvent.click(screen.getByLabelText("Mean on"));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(looks()).toEqual({ "*": { mean: { on: true, shape: "circle", size: 5 } }, B: { mean: { on: false } } });
  });

  it("a percentile row keeps its own slot: the third row can be switched on first", () => {
    useFigureDialog.setState({ open: { kind: "statBox", label: "B" } });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Marks" }));
    fireEvent.click(screen.getByLabelText("Percentile 3 on"));
    expect(screen.getByLabelText("Percentile 3 on")).toBeChecked();
    expect(screen.getByLabelText("Percentile 1 on")).not.toBeChecked();
    fireEvent.click(screen.getByLabelText("Percentile 1 on"));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(looks()).toEqual({ B: { percentiles: [{ p: 1, on: true }, { p: 99 }, { p: "min", on: true }] } });
  });

  it("all groups is the key * and a level called * has a key of its own", () => {
    useFigureDialog.setState({ open: { kind: "statBox", label: "*" } });
    render(<FigureDialogs />);
    commit("Border width", "2");
    field("Apply to", "all");
    commit("Border width", "4");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(looks()).toEqual({ "**": { edgeWidth: 2 }, "*": { edgeWidth: 4 } });
  });

  it("the gap belongs to all groups and the pitch needs sub-groups, with the reason", () => {
    useFigureDialog.setState({ open: { kind: "statBox", label: "B" } });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Spacing" }));
    expect(screen.getByLabelText("Gap between groups")).toBeDisabled();
    expect(screen.getByLabelText("Pitch inside a group")).toBeDisabled();
    expect(screen.getByText("needs sub-groups")).toBeInTheDocument();
    field("Apply to", "all");
    expect(screen.getByLabelText("Gap between groups")).toBeEnabled();
    expect(screen.getByLabelText("Pitch inside a group")).toBeDisabled(); // still no sub-group
    commit("Gap between groups", "80");
    commit("Box width", "40");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(looks()).toEqual({ "*": { gap: 80, width: 40 } });
  });

  it("writes the pitch to the page's own field when the graph has sub-groups", () => {
    useApp.setState({ statPicks: { dist2Extra: { groupRow: "comments" } } });
    useFigureDialog.setState({ open: { kind: "statBox", label: "B" } });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Spacing" }));
    field("Apply to", "all");
    commit("Pitch inside a group", "80");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ groupRow: "comments", groupPitch: 0.8 });
    expect(useApp.getState().history).toHaveLength(1); // one undo step for the look and the pitch
  });

  it("names the boxes by a label row: one undo step, saved on the page's own fields, and off for a grouped plot with the reason", () => {
    const ds = { id: "d1", name: "d", data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["a", "b"], units: ["mV", "A"], metadata: {} } };
    useApp.setState({ datasets: [ds], activeId: "d1" } as never);
    useFigureDialog.setState({ open: { kind: "statBox", label: "B" } });
    const { unmount } = render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Labels" }));
    expect(screen.getByLabelText("Label prefix")).toBeDisabled(); // no row chosen yet
    field("Label row under the axis", "units");
    field("Label prefix", "unit: ");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ labelRow: "units", labelPrefix: "unit: " });
    expect(useApp.getState().history).toHaveLength(1);
    unmount();
    useApp.setState({ statPicks: { cols: { group: 0 } } } as never);
    useFigureDialog.setState({ open: { kind: "statBox", label: "B" } });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Labels" }));
    expect(screen.getByLabelText("Label row under the axis")).toBeDisabled();
    expect(screen.getByText("A graph grouped by a column names its boxes by group.")).toBeInTheDocument();
  });
});
