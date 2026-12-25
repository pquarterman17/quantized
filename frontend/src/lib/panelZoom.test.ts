// A zoom inside a multi-panel plot, which only the drawn panels hold, against the edits around it.

import type uPlot from "uplot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePanelZoomSteps } from "../components/Stage/usePanelZoomSteps";
import { redoLast, undoLast, undoRoute } from "../store/undoRouteLazy";
import "../store/undoRoute";
import { app, notices, twoGraphs } from "../test/undoGraphs";
import { renderHook } from "@testing-library/react";
import { panelZooms } from "./panelZoom";
import { pendingViews } from "./pendingView";

let host: HTMLElement;
let plots: uPlot[];
let unmount: () => void;

function panel(): uPlot {
  const root = host.appendChild(document.createElement("div"));
  root.append(Object.assign(document.createElement("div"), { className: "u-over" }));
  const scales: Record<string, { min: number; max: number }> = { x: { min: 0, max: 4 }, y: { min: 0, max: 40 } };
  return { root, scales, batch: (fn: () => void) => fn(), setScale: (k: string, r: { min: number; max: number }) => void (scales[k] = r) } as unknown as uPlot;
}
const over = () => plots[0].root.querySelector(".u-over")!;
const mouse = (type: string, on: EventTarget = over()) => on.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 }));
const show = (min: number, max: number) => plots.forEach((u) => u.setScale("x", { min, max }));
const xs = () => plots.map((u) => [u.scales.x.min, u.scales.x.max]);
function box(min: number, max: number): void {
  mouse("mousedown");
  mouse("mouseup", document);
  show(min, max);
  vi.runAllTimers();
}

beforeEach(() => {
  twoGraphs();
  vi.useFakeTimers();
  host = document.body.appendChild(document.createElement("div"));
  plots = [panel(), panel()];
  ({ unmount } = renderHook(() => usePanelZoomSteps({ current: host }, { current: plots })));
});
afterEach(() => {
  unmount();
  host.remove();
  pendingViews.clear();
  vi.useRealTimers();
});

describe("a zoom inside a multi-panel plot", () => {
  it("is taken back before the data edit made before it, and brought again", () => {
    app().setCellValue("b", 0, 0, 99);
    box(1, 3);
    box(1, 2);
    expect(undoRoute.label!(app())).toBe("zoom");
    undoLast();
    expect(xs()).toEqual([[1, 3], [1, 3]]);
    undoLast();
    expect(xs()).toEqual([[0, 4], [0, 4]]);
    expect([app().datasets[1].data.values[0][0], app().status]).toEqual([99, "Undid zoom"]);
    undoLast();
    expect(app().datasets[1].data.values[0][0]).toBe(10);
    redoLast();
    redoLast();
    expect([app().datasets[1].data.values[0][0], xs()[0]]).toEqual([99, [1, 3]]);
  });

  it("comes after an edit made since", () => {
    box(1, 2);
    app().setPlotTitle("t");
    undoLast();
    expect([app().plotTitle, xs()[0]]).toEqual(["", [1, 2]]);
    undoLast();
    expect(xs()[0]).toEqual([0, 4]);
  });

  it("is gone once the panels are drawn again, and the plots with it", () => {
    app().setPlotTitle("t");
    box(1, 2);
    host.replaceChildren();
    undoLast();
    expect(app().plotTitle).toBe("");
    expect([panelZooms.done, panelZooms.undone]).toEqual([[], []]);
  });

  it("a press that moves nothing is no step; a double-click reset is one", () => {
    box(0, 4);
    undoLast();
    expect(notices()).toEqual(["nothing to undo"]);
    box(1, 2);
    mouse("mousedown");
    mouse("mouseup", document);
    mouse("dblclick");
    show(0, 4);
    vi.runAllTimers();
    expect(panelZooms.done).toHaveLength(2);
    undoLast();
    expect(xs()[0]).toEqual([1, 2]);
  });

  it("Ctrl+Z right after the release takes the zoom, and does nothing while a pan is held", () => {
    app().setPlotTitle("t");
    mouse("mousedown");
    show(1, 5);
    undoLast();
    expect([app().plotTitle, xs()[0]]).toEqual(["t", [1, 5]]);
    mouse("mouseup", document);
    undoLast();
    expect([app().plotTitle, xs()[0]]).toEqual(["t", [0, 4]]);
  });
});
