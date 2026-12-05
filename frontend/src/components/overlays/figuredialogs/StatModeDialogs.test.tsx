// The look popups of the plain violin, a strip group and the paired plot through the real stage and dialog host (plan item 53): a double-click
// on what is drawn opens the popup (a facet panel and the blank plot do not), a field is changed, OK saves it as ONE undo step on that mode's
// marks, "all groups" is the key `*`, the kernel and the paired colours are disabled with their reason, and what is saved reaches the draw.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { normalizeBoxLooks } from "../../../lib/boxLook";
import { defaultPlotView } from "../../../lib/plotview";
import { resolveStatMarks } from "../../../lib/statMarks";
import { boxStatsClient } from "../../../lib/statstage";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import { lookTargetAt } from "../../Stage/statLookHit";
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
const groups = ["A", "B"].map((label, k) => ({ label, values: values(k) }));
const x = Array.from({ length: 40 }, (_, i) => i * 0.8);
const density = x.map((v) => Math.exp(-((v - 16) ** 2) / 40));
const violin = (): Extract<StatDrawData, { mode: "violin" }> => ({
  mode: "violin", valueLabel: "v", groupLabel: "g", boxes: groups.map((g) => boxStatsClient(g.values, 1.5, g.label)), marks: resolveStatMarks("violin", null),
  violins: groups.map((g) => ({ label: g.label, x, density, quartiles: [5, 10, 15] as [number, number, number], n: 21 })),
});
const strip = (): Extract<StatDrawData, { mode: "strip" }> => ({
  mode: "strip", valueLabel: "v", groupLabel: "g", boxes: groups.map((g) => boxStatsClient(g.values, 1.5, g.label)), marks: resolveStatMarks("strip", null),
  points: groups.map((g) => ({ label: g.label, points: g.values.map((value, rowIndex) => ({ rowIndex, value })) })),
});
const paired = (): StatDrawData => ({ mode: "paired", series: { before: [1, 2], after: [2, 1], ids: [0, 1] }, ci: false, labels: ["b", "a"], valueLabel: "v" }) as unknown as StatDrawData;
const saved = (mode: "violin" | "strip" | "paired") => normalizeBoxLooks(useApp.getState().statMarks[mode]?.seriesLooks);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), statMarks: {}, statPicks: {}, history: [], future: [] });
});

/** A pixel of the 600 x 400 frame jsdom gives the canvas host where the hit test answers with `kind` and `label`. */
function find(d: StatDrawData, kind: string, label?: string): { x: number; y: number } {
  const rect = plotRect(600, 400, d);
  for (let px = rect.x; px < rect.x + rect.w; px += 2) {
    for (let py = rect.y; py < rect.y + rect.h; py += 2) {
      const t = lookTargetAt(d, 600, 400, px, py);
      if (t?.kind === kind && (!label || (t as { label: string }).label === label)) return { x: px, y: py };
    }
  }
  throw new Error(`no ${kind}`);
}

const commit = (label: string, value: string) => {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

describe("a double-click opens the look of what is drawn", () => {
  it.each([
    ["violin", violin(), { kind: "statViolin", label: "B" }],
    ["strip", strip(), { kind: "statStrip", label: "B" }],
    ["paired", paired(), { kind: "statPaired" }],
  ] as const)("on a flat %s plot, and not on the blank plot", async (_n, d, expected) => {
    render(<StatStagePlot draw={d} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} />);
    const host = document.querySelector("canvas")!.parentElement as HTMLElement;
    fireEvent.doubleClick(host, { clientX: 1, clientY: 1 });
    expect(useFigureDialog.getState().open).toBeNull();
    const at = find(d, expected.kind, "label" in expected ? expected.label : undefined);
    fireEvent.doubleClick(host, { clientX: at.x, clientY: at.y });
    await waitFor(() => expect(useFigureDialog.getState().open).toEqual(expected));
  });
  it("misses the gap beside a narrowed violin", () => {
    const d = violin();
    const at = find(d, "statViolin", "B");
    const narrow = { ...d, marks: resolveStatMarks("violin", { seriesLooks: { B: { width: 5 } } }) };
    expect(lookTargetAt(d, 600, 400, at.x + 25, at.y)?.kind).toBe("statViolin");
    expect(lookTargetAt(narrow, 600, 400, at.x + 25, at.y)).toBeNull();
  });
});

describe("Violin look popup", () => {
  it("edits the group, OK is one undo step, nothing is saved before OK", () => {
    useFigureDialog.setState({ open: { kind: "statViolin", label: "B" } });
    render(<FigureDialogs />);
    expect(screen.getByRole("dialog", { name: "Violin look" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Fill colour"), { target: { value: "#112233" } });
    commit("Violin width", "80");
    fireEvent.click(screen.getByRole("tab", { name: "Inner marks" }));
    fireEvent.change(screen.getByLabelText("Inner marks"), { target: { value: "both" } });
    fireEvent.click(screen.getByLabelText("Mean on"));
    expect(saved("violin")).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(saved("violin")).toEqual({ B: { fillColor: "#112233", width: 80, inner: "both", mean: { on: true } } });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(saved("violin")).toBeUndefined();
  });
  it("the kernel belongs to all groups: disabled under one group with the reason, saved on * and picked up by the stage", () => {
    useFigureDialog.setState({ open: { kind: "statViolin", label: "B" } });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Kernel" }));
    expect(screen.getByText(/whole plot/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Apply to"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText(/bandwidth/), { target: { value: "silverman" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(saved("violin")).toEqual({ "*": { bandwidth: "silverman" } });
    expect(resolveStatMarks("violin", useApp.getState().statMarks.violin).modeLooks?.["*"]?.bandwidth).toBe("silverman");
  });
});

describe("the label row under the axis (S22) from the violin and strip popups", () => {
  const ds = { id: "d1", name: "d", data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["a", "b"], units: ["mV", "A"], metadata: {} } };
  it.each([["statViolin", "Violin look"], ["statStrip", "Strip look"]] as const)("%s: the rule and the look are ONE undo step", (kind) => {
    useApp.setState({ datasets: [ds], activeId: "d1" } as never);
    useFigureDialog.setState({ open: { kind, label: "A" } });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Labels" }));
    fireEvent.change(screen.getByLabelText("Label row under the axis"), { target: { value: "units" } });
    fireEvent.change(screen.getByLabelText("Label prefix"), { target: { value: "in " } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ labelRow: "units", labelPrefix: "in " });
    expect(useApp.getState().history).toHaveLength(1);
  });
});

describe("Strip and paired popups", () => {
  it("saves a strip group's points look; the fields say why they are off while points are hidden", () => {
    useApp.setState({ statMarks: { strip: { points: "none" } } });
    useFigureDialog.setState({ open: { kind: "statStrip", label: "A" } });
    const { unmount } = render(<FigureDialogs />);
    expect(screen.getByText(/hidden by the plot's Points setting/)).toBeInTheDocument();
    expect(screen.getByLabelText("Points size")).toBeDisabled();
    unmount();
    useApp.setState({ statMarks: {} });
    render(<FigureDialogs />);
    fireEvent.change(screen.getByLabelText("Points shape"), { target: { value: "square" } });
    commit("Points size", "7");
    fireEvent.change(screen.getByLabelText("Points edge"), { target: { value: "#00ff00" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(saved("strip")).toEqual({ A: { points: { shape: "square", size: 7, edge: "#00ff00" } } });
    expect(useApp.getState().history).toHaveLength(1);
  });
  it("the paired plot: lines off, width and the direction colours, which need 'by direction'", () => {
    useFigureDialog.setState({ open: { kind: "statPaired" } });
    render(<FigureDialogs />);
    expect(screen.queryByLabelText("Apply to")).toBeNull(); // one look for the whole plot
    expect(screen.getByText(/by direction/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Lines on"));
    commit("Line width", "2.5");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(saved("paired")).toEqual({ "*": { lines: false, lineWidth: 2.5 } });
    expect(useApp.getState().history).toHaveLength(1);
  });
});
