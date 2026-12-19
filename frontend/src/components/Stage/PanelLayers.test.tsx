// The plot's layers on an x-break row (Stage/PanelLayers): a results table on the last segment at its place in THAT segment's frame, an inset
// or image on the segment that holds it (and not draggable there), and a note naming what the row leaves out.

import { fireEvent, render, waitFor } from "@testing-library/react";
import type uPlot from "uplot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Composition } from "../../lib/composition";
import type { GraphLayer } from "../../lib/graphLayers";
import { resetTableOwners } from "../../lib/tableOwners";
import { useApp } from "../../store/useApp";
import PanelLayers from "./PanelLayers";

vi.mock("uplot", () => ({ default: class { destroy(): void {} setSize(): void {} } }));

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect;

const row = { kind: "break", panels: [{ xRange: [0, 1] }, { xRange: [1, 2] }] } as unknown as Composition; // equal spans
const ROWS = [["Parameter", "Value"], ["A", "3.014"]];
const table = (auto: boolean, at: GraphLayer["at"] = [0.1, 0.1, 0.3, 0.2]): GraphLayer => ({ id: "T", kind: "table", at, rows: ROWS, header: true, ...(auto ? { auto: true as const } : {}) });
const inset = (id: string, at: GraphLayer["at"]): GraphLayer => ({
  id, kind: "inset", at, curves: [], mark: "line",
  x: { lim: null, scale: "linear", label: "", step: null }, y: { lim: null, scale: "linear", label: "", step: null },
});

/** Two segments side by side in a 1000 x 500 stage: frames at x 60..360 and 400..940. */
function mount(onNote = vi.fn()) {
  const stage = document.body.appendChild(document.createElement("div"));
  stage.className = "qzk-stage";
  stage.getBoundingClientRect = () => rect(0, 0, 1000, 500);
  const host = stage.appendChild(document.createElement("div"));
  const frames = [rect(60, 20, 300, 400), rect(400, 20, 540, 400)];
  const plots = frames.map((f) => {
    const cell = host.appendChild(document.createElement("div"));
    const over = document.createElement("div");
    over.getBoundingClientRect = () => f;
    Object.defineProperty(over, "clientHeight", { value: f.height, configurable: true });
    return { over, root: cell.appendChild(document.createElement("div")), data: [[0, 1, 2], [1, 2, 3]], scales: { x: { min: 0, max: 2 } } } as unknown as uPlot;
  });
  render(<PanelLayers plots={() => plots} composition={row} onNote={onNote} />, { container: stage });
  return { stage, onNote };
}

const initial = useApp.getState();
beforeEach(() => useApp.setState({ layers: [], annotations: [], shapes: [], regionShades: [], history: [], future: [], focusedWindowId: null }));
afterEach(() => {
  useApp.setState({ layers: initial.layers, annotations: initial.annotations, shapes: initial.shapes, regionShades: initial.regionShades });
  resetTableOwners();
  document.body.replaceChildren();
});

const boxes = () => [...document.querySelectorAll<HTMLElement>("[data-testid=graph-layer]")];

describe("PanelLayers on an x-break row", () => {
  it("puts a user-placed table at its place in the LAST segment's frame", async () => {
    useApp.setState({ layers: [table(false)] });
    mount();
    await waitFor(() => expect(boxes()[0]!.style.left).toBe("454px")); // the last frame starts at 400 and is 540 wide: 0.1 of it
  });

  it("draws an inset on the segment that holds it, and the note names the image that spans the seam", async () => {
    useApp.setState({ layers: [inset("i", [0.08, 0.1, 0.25, 0.3]), { id: "im", kind: "image", at: [0.4, 0.1, 0.2, 0.2], src: "data:image/png;base64,iVBORw0KGgo=", name: "x" }] });
    const { onNote } = mount();
    await waitFor(() => expect(boxes().map((b) => b.dataset.layerKind)).toEqual(["inset"]));
    const note = vi.mocked(onNote).mock.calls.map((c) => c[0]).filter(Boolean).pop()!;
    expect(note).toBe("Not drawn in this view: image (it spans more than one panel).");
    expect(document.querySelector("[data-testid=layers-not-drawn]")?.textContent).toBe(note);
  });

  it("does not let an arrow key nudge a re-expressed inset: its stored place is the whole plot's", async () => {
    const layers = [inset("i", [0.08, 0.1, 0.25, 0.3])];
    useApp.setState({ layers });
    mount();
    await waitFor(() => expect(boxes()).toHaveLength(1));
    fireEvent.keyDown(boxes()[0]!, { key: "ArrowRight" });
    expect(useApp.getState().layers).toEqual(layers);
  });

  it("says nothing and draws nothing for a plot with no layers", () => {
    const { onNote } = mount();
    expect(boxes()).toHaveLength(0);
    expect(document.querySelector("[data-testid=layers-not-drawn]")).toBeNull();
    expect(vi.mocked(onNote).mock.calls.every((c) => c[0] === null)).toBe(true);
  });

  it("counts the notes and shapes a row does not draw", async () => {
    useApp.setState({ annotations: [{ id: "a", x: 1, y: 1, text: "n" }], shapes: [{ id: "s", kind: "line", x1: 0, y1: 0, x2: 1, y2: 1 } as never] });
    mount();
    await waitFor(() => expect(document.querySelector("[data-testid=layers-not-drawn]")?.textContent).toMatch(/1 note .*; 1 shape /));
  });
});
