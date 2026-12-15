// The notes over a statistics plot through the real canvas component: drawn from the store's `annotations`, selected by a press on
// them (the X-Y plot's plugin, over the plot's own map), hidden with a notice when their category is not on the axis, and the page's
// stars left to the page marks. Needs a canvas backend (the suite's jsdom has one).
import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";

import { annotationsSettled } from "../../lib/annotationsLoader";
import { shapesSettled } from "../../lib/shapesLoader";
import type { Annotation } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStageCanvas from "./StatStageCanvas";
import { barSeriesAt } from "./statBarHit";
import { plotRect, type StatDrawData } from "./statRender";

const box = (label: string, q: [number, number, number], lo: number, hi: number) =>
  ({ label, q1: q[0], median: q[1], q3: q[2], iqr: q[2] - q[0], whislo: lo, whishi: hi, mean: q[1], n: 9, fliers: [] });
const BOX: StatDrawData = { mode: "box", boxes: [box("a", [3, 5, 7], 1, 9), box("b", [4, 6, 8], 2, 10)], valueLabel: "value", groupLabel: "group" };
const note = (id: string, x: number, pin: string | undefined, text = "AB", extra: Partial<Annotation> = {}): Annotation =>
  ({ id, x, y: 6, text, corner: true, ...(pin ? { look: { pin } } : {}), ...extra });

function paintedPixels(): number {
  const canvas = screen.getByTestId("stat-note-canvas") as HTMLCanvasElement;
  const px = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
  let n = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 0) n++;
  return n;
}

class NoopObserver { observe() {} unobserve() {} disconnect() {} }

describe("StatNoteLayer over the stat canvas", () => {
  beforeEach(async () => {
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = NoopObserver;
    await Promise.all([annotationsSettled, shapesSettled]);
    act(() => useApp.setState({ annotations: [], shapes: [], selectedAnnotationId: null, plotTool: "pointer", xLim: null }));
  });

  it("draws a plot with no objects exactly as before: one canvas, no layer", () => {
    const { container } = render(<StatStageCanvas data={BOX} theme="dark" accent="violet" notes />);
    expect(container.querySelectorAll("canvas")).toHaveLength(1);
    expect(screen.queryByTestId("stat-note-canvas")).toBeNull();
  });

  it("draws a pinned note over its slot", async () => {
    act(() => useApp.setState({ annotations: [note("n1", 1.9, "2|label:b")] }));
    render(<StatStageCanvas data={BOX} theme="dark" accent="violet" notes />);
    await screen.findByTestId("stat-note-canvas");
    await waitFor(() => expect(paintedPixels()).toBeGreaterThan(20));
  });

  it("counts the notes whose category is gone and says so, never drawing them over another one", async () => {
    act(() => useApp.setState({ annotations: [note("n1", 1.9, "2|label:removed"), note("n2", 1, undefined, "plain")] }));
    render(<StatStageCanvas data={BOX} theme="dark" accent="violet" notes />);
    expect(await screen.findByTestId("stat-notes-note")).toHaveTextContent(/2 notes or shapes not drawn/);
    expect(paintedPixels()).toBe(0);
  });

  it("takes a page note written on a layer range of 0.5 to 1.5 onto the slots of a three-box axis (soil deep's x title)", async () => {
    const three: StatDrawData = { ...BOX, boxes: [...BOX.boxes, box("c", [2, 4, 6], 0, 8)] } as StatDrawData;
    act(() => useApp.setState({ annotations: [note("figann-t", 0.92, undefined, "soil deep")], xLim: [0.5, 1.5] }));
    render(<StatStageCanvas data={three} theme="dark" accent="violet" notes />);
    await waitFor(() => expect(useApp.getState().annotations[0].look?.pin).toBeDefined());
    const a = useApp.getState().annotations[0];
    expect(a.x).toBeCloseTo(0.5 + (0.92 - 0.5) * 3, 6); // the same share of the plot's width
    expect(a.look?.pin).toBe("0|-"); // no slot: the label keys are not settled at the first frame
    expect(screen.queryByTestId("stat-notes-note")).toBeNull(); // nothing is "not on the axis"
  });

  it("leaves the page's significance stars to the page marks", async () => {
    act(() => useApp.setState({ annotations: [note("s", 1, undefined, "***", { corner: "tc" })] }));
    const { container } = render(<StatStageCanvas data={BOX} theme="dark" accent="violet" notes />);
    await new Promise((r) => setTimeout(r, 100)); // the layer loads
    expect(container.querySelectorAll("canvas")).toHaveLength(1);
    expect(screen.queryByTestId("stat-notes-note")).toBeNull();
  });

  it("stands a note by its data units on a numeric axis (a histogram)", async () => {
    const hist = { mode: "histogram", edges: [0, 1, 2], counts: [3, 4], density: false, valueLabel: "v" } as unknown as StatDrawData;
    act(() => useApp.setState({ annotations: [note("n1", 1, undefined, "AB", { y: 3 })] }));
    render(<StatStageCanvas data={hist} theme="dark" accent="violet" notes />);
    await screen.findByTestId("stat-note-canvas");
    // a histogram has a map (numeric x); the note stands where its data units say
    await waitFor(() => expect(paintedPixels()).toBeGreaterThan(20));
  });

  it("draws the formatted parts of a note (a coloured run) as the X-Y plot does", async () => {
    const rich = note("r", 1.9, "2|label:b", "AB", { look: { pin: "2|label:b", rich: "<color=#ff0000>A</color>B" } });
    act(() => useApp.setState({ annotations: [rich] }));
    render(<StatStageCanvas data={BOX} theme="dark" accent="violet" notes />);
    const canvas = (await screen.findByTestId("stat-note-canvas")) as HTMLCanvasElement;
    await waitFor(() => expect(paintedPixels()).toBeGreaterThan(20));
    const px = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let red = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 60 && px[i] > 150 && px[i + 1] < 90 && px[i + 2] < 90) red++;
    expect(red).toBeGreaterThan(2);
  });
});

describe("a click on empty plot area of a page with notes", () => {
  it("is not a touch of an object: a double-click on a bar right after it still opens the bar's look", async () => {
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = NoopObserver;
    await Promise.all([annotationsSettled, shapesSettled]);
    const bars = { mode: "bar", valueLabel: "v", groupLabel: "g", stacked: false, data: { seriesLabels: ["A", "B"], groups: ["g1", "g2"].map((label) => ({ label, series: [{ mean: 2, sem: 0.1, n: 4 }, { mean: 3, sem: 0.1, n: 4 }] })) } } as unknown as StatDrawData;
    act(() => useApp.setState({ annotations: [note("n1", 1.9, "2|label:g2", "AB", { y: 3.5 })], shapes: [], plotTool: "pointer", xLim: null }));
    const onBar = vi.fn();
    const { container } = render(<StatStageCanvas data={bars} theme="dark" accent="violet" notes onBarDoubleClick={onBar} />);
    await screen.findByTestId("stat-note-canvas");
    const host = container.querySelector("canvas")!.parentElement as HTMLElement;
    await waitFor(() => expect(paintedPixels()).toBeGreaterThan(20)); // the layer has drawn: its plugins are on the host
    await new Promise((r) => setTimeout(r, 1500));
    // the press and release of a click on blank plot area (the layer reports it as "select nothing")
    fireEvent.mouseDown(host, { clientX: 560, clientY: 40, button: 0 });
    fireEvent.mouseUp(document, { clientX: 560, clientY: 40, button: 0 });
    const rect = plotRect(600, 400, bars);
    const y = rect.y + rect.h - 3;
    let x = rect.x;
    while (x < rect.x + rect.w && barSeriesAt(bars, 600, 400, x, y) === null) x += 1;
    fireEvent.doubleClick(host, { clientX: x + host.getBoundingClientRect().left, clientY: y + host.getBoundingClientRect().top });
    expect(onBar).toHaveBeenCalledTimes(1);
  });
});
