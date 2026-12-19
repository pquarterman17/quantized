// A results table with no clear spot inside the plot stands beside it (lib/tableBeside, tableBesideLive): the stage gives
// the plot host the room, the table sits at the stage's right edge, a drag onto the plot makes it the user's and gives the
// width back, and undo restores it. A table with a clear spot, or one the user placed, is not touched.

import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { createRef } from "react";
import type uPlot from "uplot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GraphLayer } from "../../lib/graphLayers";
import { tableSizePx } from "../../lib/fitTableSize";
import { BESIDE_GAP } from "../../lib/tableBeside";
import { useApp } from "../../store/useApp";
import GraphLayers from "./GraphLayers";

vi.mock("uplot", () => ({ default: class { destroy(): void {} setSize(): void {} } }));

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect;

const ROWS = [["Parameter", "Value"], ["A", "3.014 ± 0.010"], ["τ", "1.988 ± 0.018"], ["R²", "0.99955"]];
/** Four scattered series that fill the plot: no clear spot for a table. */
const lattice = (() => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const x = Array.from({ length: 300 }, (_, i) => i);
  return [x, ...[0, 1, 2, 3].map(() => x.map(() => rnd() * 30))];
})();
const decay = (() => {
  const x = Array.from({ length: 41 }, (_, i) => i / 4);
  return [x, x.map((v) => 3 * Math.exp(-v / 2) + 0.2)];
})();

function mount(data: number[][]) {
  const stage = document.body.appendChild(document.createElement("div"));
  stage.className = "qzk-stage";
  stage.getBoundingClientRect = () => rect(0, 0, 1000, 500);
  const host = stage.appendChild(document.createElement("div"));
  Object.defineProperty(host, "clientWidth", { value: 900, configurable: true });
  const over = document.createElement("div");
  over.getBoundingClientRect = () => rect(60, 20, 700, 400);
  Object.defineProperty(over, "clientHeight", { value: 400, configurable: true });
  const ref = createRef<uPlot | null>() as { current: uPlot | null };
  ref.current = { over, root: host.appendChild(document.createElement("div")), data, scales: { x: { min: 0, max: 60 } } } as unknown as uPlot;
  render(<GraphLayers plotRef={ref} />, { container: stage });
  return stage;
}

const T = (auto: boolean): GraphLayer => ({ id: "T1", kind: "table", at: [0.6, 0.05, 0.3, 0.3], rows: ROWS, header: true, ...(auto ? { auto: true as const } : {}) });
const initial = useApp.getState();
beforeEach(() => useApp.setState({ layers: [], history: [], future: [], focusedWindowId: null }));
afterEach(() => useApp.setState({ layers: initial.layers, plotWindows: initial.plotWindows }));

const tableBox = () => document.querySelector<HTMLElement>("[data-layer-kind=table]")!;

describe("a results table beside the plot", () => {
  it("stands at the stage's right edge and the stage gives the plot the room", async () => {
    useApp.setState({ layers: [T(true)] });
    const stage = mount(lattice);
    const px = tableSizePx(ROWS);
    await waitFor(() => expect(stage.style.getPropertyValue("--qz-table-room")).toBe(`${px.w + BESIDE_GAP}px`));
    expect(Number.parseFloat(tableBox().style.left)).toBe(1000 - BESIDE_GAP - Math.round(px.w));
    expect(tableBox().style.top).toBe("20px"); // the plot frame's top
  });

  it("leaves a table with a clear spot inside the plot (no room, its own place)", async () => {
    useApp.setState({ layers: [T(true)] });
    const stage = mount(decay as number[][]);
    await waitFor(() => expect(tableBox().style.left).not.toBe("0px"));
    expect(stage.style.getPropertyValue("--qz-table-room")).toBe("");
  });

  it("never moves a table the user placed", async () => {
    useApp.setState({ layers: [T(false)] });
    const stage = mount(lattice);
    await waitFor(() => expect(tableBox().style.left).toBe(`${60 + 0.6 * 700}px`));
    expect(stage.style.getPropertyValue("--qz-table-room")).toBe("");
  });

  it("dragged onto the plot it is the user's and the plot gets its width back; undo puts it beside again", async () => {
    useApp.setState({ layers: [T(true)] });
    const stage = mount(lattice);
    await waitFor(() => expect(stage.style.getPropertyValue("--qz-table-room")).not.toBe(""));
    const box = tableBox();
    const left = Number.parseFloat(box.style.left);
    fireEvent.pointerDown(box, { button: 0, clientX: left + 10, clientY: 40, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: left - 300, clientY: 80, pointerId: 1 });
    fireEvent.pointerUp(box, { pointerId: 1 });
    const mine = () => useApp.getState().layers.find((l) => l.id === "T1")! as Extract<GraphLayer, { kind: "table" }>;
    expect(mine().auto).toBeUndefined();
    expect(mine().at[0]).toBeGreaterThan(0.3);
    expect(mine().at[0] + mine().at[2]).toBeLessThanOrEqual(1);
    await waitFor(() => expect(stage.style.getPropertyValue("--qz-table-room")).toBe(""));
    act(() => useApp.getState().undo());
    expect(mine().auto).toBe(true);
    await waitFor(() => expect(stage.style.getPropertyValue("--qz-table-room")).not.toBe(""));
  });
});
