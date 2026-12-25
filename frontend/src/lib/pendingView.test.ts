// A view gesture that has not recorded its step yet (lib/pendingView) when Ctrl+Z, a press or an import comes. Each test
// puts the event INSIDE the window by holding the clock, so nothing here depends on how fast it runs.

import type uPlot from "uplot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { flush, handleKey, type KbCtx } from "../components/Stage/plotKeyboardCore";
import { undoLast } from "../store/undoRouteLazy";
import { endAxisScroll, scrollAxisTo } from "../store/graphBrowserActions";
import { app, picture, sheet, twoGraphs, zoom } from "../test/undoGraphs";
import { pendingViews } from "./pendingView";
import { viewBounds, viewHistoryPlugin } from "./uplotTools";

/** A plot with just what the plugin and the keyboard read: scales that a gesture moves. */
function fakePlot() {
  const over = document.createElement("div");
  document.body.append(over);
  const scales = { x: { min: 0, max: 4 }, y: { min: 0, max: 40 } };
  const u = {
    over, scales, axes: [],
    posToVal: (p: number) => p, valToPos: (v: number) => v,
    batch: (fn: () => void) => fn(),
    setScale: (k: "x" | "y", r: { min: number; max: number }) => void (scales[k] = r),
  } as unknown as uPlot;
  const plugin = viewHistoryPlugin((before, after) => app().recordView(before, after));
  const hook = (name: "ready" | "destroy") => (plugin.hooks[name] as (u: uPlot) => void)(u);
  hook("ready");
  return { u, over, show: (min: number, max: number) => void (scales.x = { min, max }), destroy: () => hook("destroy") };
}

let plot: ReturnType<typeof fakePlot>;
beforeEach(() => {
  twoGraphs();
  vi.useFakeTimers();
  plot = fakePlot();
});
afterEach(() => {
  plot.destroy();
  plot.over.remove();
  pendingViews.clear();
  vi.useRealTimers();
});
const wheel = (min: number, max: number) => {
  plot.over.dispatchEvent(new WheelEvent("wheel", { bubbles: true })); // the plugin hears it before the zoom moves the plot
  plot.show(min, max);
};
const mouse = (type: string, on: EventTarget = plot.over) => on.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 }));

describe("a wheel burst", () => {
  it("is one step however many ticks, and Ctrl+Z before its idle time takes the burst, not the import", () => {
    app().addDataset(sheet("c"));
    const before = picture();
    wheel(1, 3);
    vi.advanceTimersByTime(159);
    wheel(1, 2);
    expect(app().viewHistory).toHaveLength(0);
    undoLast();
    expect(picture()).toEqual(before);
    vi.runAllTimers();
    expect(picture()).toEqual(before); // recorded once
    expect(app().viewFuture).toHaveLength(1);
  });

  it("belongs to the graph it was made on when a press then brings another to the front", () => {
    wheel(1, 2);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    app().focusWindow("A");
    vi.runAllTimers();
    expect(app().xLim).toBeNull();
    app().focusWindow("B");
    expect(app().xLim).toEqual([1, 2]);
  });

  it("is never put on data that arrives while it waits", () => {
    wheel(1, 2);
    app().addDataset(sheet("c"));
    vi.runAllTimers();
    expect(app().xLim).toBeNull();
    expect(app().viewHistory).toHaveLength(0);
  });
});

describe("the axis scroller", () => {
  it("held down on a key is one step, not one per repeat", () => {
    zoom([1, 2]);
    const slider = document.body.appendChild(Object.assign(document.createElement("input"), { type: "range" }));
    for (let i = 1; i <= 10; i++) {
      slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      scrollAxisTo("x", { min: 0, max: 10 } as never, i / 10);
    }
    endAxisScroll();
    expect(app().viewHistory).toHaveLength(2);
    slider.remove();
  });
});

describe("a pan drag", () => {
  it("is one step; Ctrl+Z while it is held does nothing", () => {
    app().setCellValue("b", 0, 0, 99);
    mouse("mousedown");
    for (const at of [1, 2, 3]) plot.show(at, at + 4);
    undoLast();
    expect(app().datasets[1].data.values[0][0]).toBe(99);
    mouse("mouseup", document);
    undoLast(); // before the release's own turn has come: it is settled first
    expect(app().datasets[1].data.values[0][0]).toBe(99);
    expect([app().xLim, app().viewFuture.length]).toEqual([null, 1]);
    vi.runAllTimers();
    expect(app().viewHistory).toHaveLength(0);
  });

  it("a plain press holds nothing back, and a release that was never seen does not lock Undo", () => {
    app().setPlotTitle("t");
    mouse("mousedown");
    undoLast();
    expect(app().plotTitle).toBe("");
    wheel(1, 2); // no button is down: that press is over
    undoLast();
    expect(app().viewFuture).toHaveLength(1);
  });
});

describe("a key burst", () => {
  it("is settled by Ctrl+Z, and continued by the next arrow", () => {
    const c = { plotRef: { current: plot.u }, payload: { data: [[0, 4]], series: [] }, setLive: () => {}, cur: null, pending: null, timer: null,
      onViewChange: (b: never, a: never) => app().recordView(b, a) } as unknown as KbCtx;
    Object.defineProperties(plot.over, { clientWidth: { value: 4 }, clientHeight: { value: 40 } });
    app().setPlotTitle("t");
    handleKey(c, "ArrowRight", true);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }));
    expect(app().viewHistory).toHaveLength(0);
    handleKey(c, "ArrowRight", true);
    expect(viewBounds(plot.u).xLim).not.toEqual([0, 4]);
    undoLast();
    expect([app().plotTitle, app().xLim, app().viewFuture.length]).toEqual(["t", null, 1]);
    handleKey(c, "ArrowLeft", true);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); // shows other data
    expect(app().viewHistory).toHaveLength(1);
    flush(c);
    expect(app().viewHistory).toHaveLength(1);
  });
});
