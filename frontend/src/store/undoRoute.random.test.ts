// Random sequences of edits, zooms, focus and dataset changes, Previous / Next view, undo and redo, checked after every
// step against what the model in ./undoRoute promises. Seeded: a failure names its seed and prints the sequence.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { commitViewAxis } from "./axisGestureCommit";
import { ownsNav, stampOf } from "./historyNav";
import { createPopupSession } from "./popupSession";
import { redoLast, undoLast } from "./undoRouteLazy";
import { commitTypedLim } from "./typedLimits";
import { app, picture, sheet, twoGraphs, zoom, type Range } from "../test/undoGraphs";
import type { ViewHistoryEntry } from "./viewHistory";

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const there = (e: ViewHistoryEntry): boolean =>
  e.doc === app().docEpoch && app().plotWindows.some((w) => w.id === e.win) && app().datasets.some((d) => d.id === e.ds);
const sizes = () => [app().history.length, app().future.length, app().viewHistory.length, app().viewFuture.length];

function play(seed: number, steps: number): void {
  const r = random(seed);
  const int = (n: number) => Math.floor(r() * n);
  const range = (): Range => { const lo = 1 + int(20); return [lo, lo + 1 + int(20)]; };
  let n = 0;
  const any = <T,>(list: readonly T[]): T => list[int(list.length)];
  const actions: Record<string, () => void> = {
    zoom: () => zoom(range(), range()),
    zoomRight: () => zoom(range(), range(), range()),
    axisDrag: () => commitViewAxis(any(["x", "y"]), range(), "pan", { xLim: [0, 4], yLim: [0, 40] } as never),
    typed: () => commitTypedLim(any(["x", "y"] as const), range()),
    popup: () => createPopupSession(app, "format axis").run(() => (app().setXScale(any(["linear", "log"] as const)), app().setXLim(range()))),
    reset,
    title: () => app().setPlotTitle(`t${++n}`),
    scale: () => app().setXScale(any(["linear", "log"] as const)),
    rightLimits: () => app().setY2Lim(range()),
    cell: () => app().datasets.length && app().setCellValue(any(app().datasets).id, 0, 0, ++n),
    add: () => app().addDataset(sheet(`n${++n}`)),
    remove: () => app().datasets.length > 1 && app().removeDatasets([any(app().datasets).id]),
    focus: () => app().focusWindow(any(app().plotWindows).id),
    show: () => app().datasets.length && app().setActive(any(app().datasets).id),
    close: () => app().plotWindows.length > 1 && app().closeWindow(any(app().plotWindows).id),
    back: () => {
      const [was, n] = [picture(), sizes()[2]];
      // A zoom dropped by showing other data: Redo brings the zoom, not auto. An edit that chose auto is no such case.
      const zoomed = app().viewHistory.filter((e) => e.win === app().focusedWindowId && e.ds === app().activeId).at(-1);
      const onAuto = !app().xLim && !app().yLim && zoomed && !app().history.some((e) => ownsNav(e.snapshot) && e.snapshot.focusedWindowId === zoomed.win && e.seq > stampOf(zoomed));
      app().backView();
      if (sizes()[2] === n) return expect(picture(), say()).toEqual(was);
      redoLast();
      if (!onAuto) expect(picture(), `${say()}: redo did not return what Previous view took`).toEqual(was);
      app().backView();
    },
    forward: () => app().forwardView(),
  };
  const log: string[] = [];
  const say = () => `seed ${seed}: ${log.join(" ")}`;

  const undo = () => {
    const [was, stacks, front] = [picture(), sizes(), app().focusedWindowId];
    const top = app().history.at(-1);
    const newer = app().viewHistory.some((e) => stampOf(e) > (top?.seq ?? 0) && there(e));
    undoLast();
    const now = picture();
    if (newer) expect(now.data, `${say()}: data undone under a newer view step`).toEqual(was.data);
    const moved = JSON.stringify(sizes()) !== JSON.stringify(stacks);
    if (!moved) return expect(now, `${say()}: nothing undone, yet the state changed`).toEqual(was);
    const edited = sizes()[0] !== stacks[0];
    if (!edited) { // a view step: the graph in front, and nothing else
      expect(app().focusedWindowId, say()).toBe(front);
      expect(now.data, say()).toEqual(was.data);
      expect(now.graphs.filter((g) => g[0] !== front), say()).toEqual(was.graphs.filter((g) => g[0] !== front));
    }
    redoLast();
    // An edit that takes its graph's range with it brings that graph to the front, and leaves it there.
    const brought = edited && top && ownsNav(top.snapshot) && top.snapshot.focusedWindowId !== was.front;
    expect(picture(), `${say()}: redo did not return`).toEqual(brought ? { ...was, front: top.snapshot.focusedWindowId, active: app().activeId } : was);
    expect(sizes(), `${say()}: a step was lost`).toEqual(stacks);
    undoLast();
    expect(picture(), `${say()}: a second undo went elsewhere`).toEqual(now);
  };
  const redo = () => {
    const [was, stacks] = [picture(), sizes()];
    redoLast();
    if (JSON.stringify(sizes()) === JSON.stringify(stacks)) expect(picture(), say()).toEqual(was);
  };

  const names = [...Object.keys(actions), "zoom", "zoom", "focus", "undo", "undo", "undo", "undo", "redo", "redo"];
  for (let i = 0; i < steps; i++) {
    const name = any(names);
    log.push(name);
    if (name === "undo") undo();
    else if (name === "redo") redo();
    else actions[name]();
  }
}

const reset = () => app().recordView({ xLim: app().xLim, yLim: app().yLim, y2Lim: app().y2Lim }, { xLim: null, yLim: null, y2Lim: null });

/** Edits and view steps of ONE graph: undone to the start and redone to the end, each state is met again in order. */
function unwind(seed: number): void {
  const r = random(seed);
  const range = (): Range => { const lo = 1 + r() * 20; return [lo, lo + 1 + r() * 20]; };
  const seen = [picture()];
  let n = 0;
  for (let i = 0; i < 30; i++) {
    const k = Math.floor(r() * 7);
    if (k === 0) zoom(range(), range());
    else if (k === 1) zoom(range(), range(), range());
    else if (k === 2) app().setPlotTitle(`t${++n}`);
    else if (k === 3) app().setCellValue("b", 0, 0, 100 + ++n);
    else if (k === 4) app().setY2Lim(range());
    else if (k === 5) reset();
    else createPopupSession(app, "format axis").run(() => (app().setXScale(r() < 0.5 ? "log" : "linear"), app().setXLim(r() < 0.3 ? null : range())));
    // A reset of a view on auto is no step: its state would be met twice.
    if (app().history.length + app().viewHistory.length === seen.length - 1) { i--; continue; }
    seen.push(picture());
  }
  for (let i = 29; i >= 0; i--) {
    undoLast();
    expect(picture(), `seed ${seed}, undo to ${i}`).toEqual(seen[i]);
  }
  for (let i = 1; i <= 30; i++) {
    redoLast();
    expect(picture(), `seed ${seed}, redo to ${i}`).toEqual(seen[i]);
  }
}

describe("undo and redo over random sequences", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("no data is undone under a newer view step, no step is lost or put on another graph, and redo returns", () => {
    for (let seed = 1; seed <= 150; seed++) {
      twoGraphs();
      play(seed, 45);
    }
  });

  it("one graph's steps unwind and replay state by state", () => {
    for (let seed = 1; seed <= 60; seed++) {
      twoGraphs();
      unwind(seed);
    }
  });
});
