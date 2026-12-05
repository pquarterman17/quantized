// The significance marks' look popup through the real stage and dialog host (plan item 53, S27/P78/S25): a double-click on a bracket opens it
// (a blank spot does not), OK saves the look as ONE undo step on that plot type's marks, and the resolved marks carry it.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultPlotView } from "../../../lib/plotview";
import { buildComparisons } from "../../../lib/statComparisons";
import { resolveStatMarks } from "../../../lib/statMarks";
import { boxStatsClient } from "../../../lib/statstage";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import { layoutComparisons } from "../../Stage/statCompareLayout";
import { plotRect, type StatDrawData } from "../../Stage/statRender";
import { sigMarkAt } from "../../Stage/statSigHit";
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

const G = [{ label: "a", values: [1, 2, 3] }, { label: "b", values: [4, 5, 6] }, { label: "c", values: [9, 10, 11] }];
const marked = (): StatDrawData => {
  const d = { mode: "box", boxes: G.map((g) => ({ ...boxStatsClient(g.values), label: g.label })), valueLabel: "y", groupLabel: "g", marks: resolveStatMarks("box", {}) } as Extract<StatDrawData, { mode: "box" }>;
  const r = buildComparisons("tukey", "brackets", false, [2, 5, 10], [{ a: 0, b: 2, p: 0.001 }], null);
  if ("error" in r) throw new Error(r.error);
  return { ...d, comparisons: layoutComparisons(d, r, [0, 1, 2]) };
};
const commit = (label: string, value: string) => {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), statMarks: {}, statPicks: {}, history: [], future: [] });
});

it("a double-click on a bracket opens the popup for the plot type; a blank spot does not", async () => {
  const d = marked();
  render(<StatStagePlot draw={d} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} />);
  const host = document.querySelector("canvas")!.parentElement as HTMLElement;
  fireEvent.doubleClick(host, { clientX: 1, clientY: 1 });
  expect(useFigureDialog.getState().open).toBeNull();
  const rect = plotRect(600, 400, d);
  let at: { x: number; y: number } | null = null;
  for (let x = rect.x; x < rect.x + rect.w && !at; x += 2) for (let y = rect.y; y < rect.y + rect.h && !at; y += 2) if (sigMarkAt(d, 600, 400, x, y)) at = { x, y };
  fireEvent.doubleClick(host, { clientX: at!.x, clientY: at!.y });
  await waitFor(() => expect(useFigureDialog.getState().open).toEqual({ kind: "statSig", mode: "box" }));
});

describe("Significance marks popup", () => {
  it("nothing is saved before OK; OK is one undo step; the resolved marks carry the look", () => {
    useFigureDialog.setState({ open: { kind: "statSig", mode: "box" } });
    render(<FigureDialogs />);
    expect(screen.getByRole("dialog", { name: "Significance marks" })).toBeInTheDocument();
    commit("Marks font size", "9");
    fireEvent.click(screen.getByLabelText("Marks bold"));
    fireEvent.change(screen.getByLabelText("Marks colour"), { target: { value: "#aa0000" } });
    commit("Bracket line width", "2");
    commit("Bracket gap", "8");
    commit("Bracket tip length", "4");
    expect(useApp.getState().statMarks.box?.sigLook).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(useApp.getState().statMarks.box?.sigLook).toEqual({ size: 9, bold: true, color: "#aa0000", lineWidth: 2, gap: 8, tip: 4 });
    expect(resolveStatMarks("box", useApp.getState().statMarks.box).sigLook?.gap).toBe(8);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().statMarks.box?.sigLook).toBeUndefined();
  });
  it("Reset look clears it, and a plot nobody touched keeps no key", () => {
    useApp.setState({ statMarks: { bar: { sigLook: { size: 9 } } } });
    useFigureDialog.setState({ open: { kind: "statSig", mode: "bar" } });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("button", { name: "Reset look" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(useApp.getState().statMarks.bar?.sigLook).toBeUndefined();
  });
});
