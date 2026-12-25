// A drag against the real stores: one Undo step, Escape leaves none, a click that never moves writes nothing, a refusal says why,
// the keyboard's steps are one step, and the listeners are on the document the pane lives in.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { appendSample } from "../../../lib/reflWsLayerOps";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { axesOf, type Axes } from "./reflWsDrag";
import { beginDrag, nudge, type DragArgs } from "./reflWsDragSession";
import { resetDragForTests, useReflDrag } from "./reflWsDragState";
import { starterModel } from "./reflWsModelOps";
import { resetSlideForTests, slide, slideDown } from "./reflWsSlide";
import { end, HOLD_MS, resetUndoForTests, undo, useReflUndo } from "./reflWsUndo";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";
import type { WsModel } from "./reflWsTypes";

const AXES = axesOf({ left: 0, width: 400, top: 0, height: 200, min: 0, max: 400, y: [0, 10], y2: [0, 2] }) as Axes;
const steps = (): number => useReflUndo.getState().past.length;
const model = (): WsModel => useReflWorkspace.getState().model as WsModel;
const film = (): string => model().layers[1].id;
const args = (over: Partial<DragArgs> = {}): DragArgs => ({ layerId: film(), kind: "thickness", sample: "S1", axes: AXES, unit: "sld", name: "Nickel thickness", ...over });
const ptr = (type: string, x: number, y: number): Event => Object.assign(new Event(type, { bubbles: true }), { clientX: x, clientY: y });
const move = (x: number, y = 0): void => void document.dispatchEvent(ptr("pointermove", x, y));
const up = (): void => void document.dispatchEvent(ptr("pointerup", 0, 0));
const escape = (): boolean => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

beforeEach(() => {
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  const two = (appendSample(starterModel(TEST_PRESETS, "neutron")) as { model: WsModel }).model;
  const row = (sample: "S1" | "S2") => ({ sample, channel: { datasetId: "d", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: "+" as const } });
  useReflWorkspace.getState().setModel({ ...two, data: [row("S1"), row("S2")] });
  resetUndoForTests();
  resetDragForTests();
  resetSlideForTests();
  end();
});

describe("a drag", () => {
  it("is one Undo step, however many moves, and Undo puts the old value back", () => {
    const t0 = model().layers[1].thickness.value;
    expect(beginDrag({ clientX: 100, clientY: 0 }, document.body, args())).toBe(true);
    move(110);
    move(130);
    move(160);
    expect(model().layers[1].thickness.value).toBeCloseTo(t0 + 60, 6);
    expect(useReflDrag.getState().active).toBe(true);
    expect(useReflDrag.getState().frozen?.x).toEqual([0, 400]);
    up();
    expect(steps()).toBe(1);
    expect(useReflDrag.getState().active).toBe(false);
    expect(useReflDrag.getState().frozen).toBeNull();
    undo();
    expect(model().layers[1].thickness.value).toBe(t0);
  });

  it("Escape puts the old value back and leaves no step; the Escape is not passed on", () => {
    const was = model();
    beginDrag({ clientX: 100, clientY: 0 }, document.body, args());
    move(150);
    expect(model().layers[1].thickness.value).not.toBe(was.layers[1].thickness.value);
    const reached: string[] = [];
    window.addEventListener("keydown", () => reached.push("window"), { once: true });
    escape();
    expect(JSON.stringify(model().layers)).toBe(JSON.stringify(was.layers));
    expect(steps()).toBe(0);
    expect(useReflDrag.getState().active).toBe(false);
    expect(reached).toEqual([]);
    move(200); // nothing listens any more
    expect(JSON.stringify(model().layers)).toBe(JSON.stringify(was.layers));
  });

  it("a press that never moves writes nothing and takes no step", () => {
    const was = model();
    beginDrag({ clientX: 100, clientY: 0 }, document.body, args());
    move(101);
    up();
    expect(model()).toBe(was);
    expect(steps()).toBe(0);
  });

  it("a drag straight after another edit is a step of its own", () => {
    useReflWorkspace.setState({ model: { ...model(), layers: model().layers.map((l, i) => (i === 1 ? { ...l, name: "Ni" } : l)) } });
    expect(steps()).toBe(1);
    beginDrag({ clientX: 0, clientY: 0 }, document.body, args());
    move(20);
    up();
    expect(steps()).toBe(2);
  });

  it("the SLD follows the pointer up the axis and never changes fixed or fitted", () => {
    const was = model().layers[1].sld;
    beginDrag({ clientX: 0, clientY: 100 }, document.body, args({ kind: "sld", name: "Nickel SLD" }));
    move(0, 60); // 40 px up = 2 (1e-6)
    up();
    const now = model().layers[1].sld;
    expect(now.value).toBeCloseTo(was.value + 2e-6, 10);
    expect(now.vary).toBe(was.vary);
  });

  it("a value a constraint sets is refused with its reason and nothing is written", () => {
    const m = model();
    useReflWorkspace.setState({ model: { ...m, constraints: [{ id: "c", target: "L1.thickness", expr: "100 + L1.roughness" }] } });
    end();
    const before = steps();
    expect(beginDrag({ clientX: 0, clientY: 0 }, document.body, args())).toBe(false);
    expect(useReflDrag.getState().readout).toMatchObject({ kind: "refusal" });
    expect(useReflDrag.getState().readout?.text).toMatch(/constraint/);
    move(50);
    expect(steps()).toBe(before);
  });

  it("listens on the document of the element it was pressed on", () => {
    const frame = document.implementation.createHTMLDocument("second window");
    const el = frame.body.appendChild(frame.createElement("div"));
    const t0 = model().layers[1].thickness.value;
    beginDrag({ clientX: 0, clientY: 0 }, el, args());
    move(30); // the main document: not this drag's
    expect(model().layers[1].thickness.value).toBe(t0);
    frame.dispatchEvent(ptr("pointermove", 30, 0));
    expect(model().layers[1].thickness.value).toBeCloseTo(t0 + 30, 6);
    frame.dispatchEvent(ptr("pointerup", 0, 0));
    expect(steps()).toBe(1);
  });
});

describe("the keyboard", () => {
  it("steps close together are one Undo step; Shift is ten times coarser", () => {
    const t0 = model().layers[1].thickness.value;
    nudge(args(), 1, false);
    nudge(args(), 1, false);
    nudge(args(), 1, true);
    expect(model().layers[1].thickness.value).toBeCloseTo(t0 + 2 + 2 + 20, 6);
    expect(steps()).toBe(1);
    nudge(args(), -1, false);
    expect(steps()).toBe(1);
    undo();
    expect(model().layers[1].thickness.value).toBe(t0);
  });
  it("a locked value says why and does not move", () => {
    const m = model();
    useReflWorkspace.setState({ model: { ...m, constraints: [{ id: "c", target: "L1.thickness", expr: "100 + L1.roughness" }] } });
    const t0 = model().layers[1].thickness.value;
    nudge(args(), 1, false);
    expect(model().layers[1].thickness.value).toBe(t0);
    expect(useReflDrag.getState().readout?.kind).toBe("refusal");
  });
});

describe("a pointer that rests mid-gesture", () => {
  const edit = (): void => {
    const m = model();
    const layers = m.layers.map((l, i) => (i === 1 ? { ...l, thickness: { ...l.thickness, value: l.thickness.value + 1 } } : l));
    useReflWorkspace.setState({ model: { ...m, layers } });
  };
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const pause = (): void => void vi.advanceTimersByTime(HOLD_MS * 3);

  it("does not split a drag: one Undo step goes back to the start", () => {
    const t0 = model().layers[1].thickness.value;
    beginDrag({ clientX: 100, clientY: 0 }, document.body, args());
    move(120);
    pause();
    move(140);
    up();
    expect(steps()).toBe(1);
    undo();
    expect(model().layers[1].thickness.value).toBe(t0);
  });

  it("does not split a drag that Escape takes back", () => {
    const t0 = model().layers[1].thickness.value;
    beginDrag({ clientX: 100, clientY: 0 }, document.body, args());
    move(120);
    pause();
    move(140);
    escape();
    expect(model().layers[1].thickness.value).toBe(t0);
    expect(steps()).toBe(0);
  });

  it("does not split a slide on a slider", () => {
    const set = (v: number) => () => {
      const m = model();
      useReflWorkspace.setState({ model: { ...m, layers: m.layers.map((l, i) => (i === 1 ? { ...l, thickness: { ...l.thickness, value: v } } : l)) } });
    };
    slideDown(document.body);
    slide("Slide", set(210), "a");
    pause();
    slide("Slide", set(220), "b");
    up();
    expect(steps()).toBe(1);
  });

  it("is ended by a new press when its release was lost, so later edits are their own steps", () => {
    beginDrag({ clientX: 100, clientY: 0 }, document.body, args());
    move(120);
    document.body.dispatchEvent(ptr("pointerdown", 0, 0));
    useReflWorkspace.getState().setModel({ ...model() });
    expect(steps()).toBe(2);
  });

  it("is ended by a new press on a slider, or by its window going away", () => {
    for (const lose of [() => document.body.dispatchEvent(ptr("pointerdown", 0, 0)), () => window.dispatchEvent(new Event("pagehide"))]) {
      for (const start of [() => (slideDown(document.body), slide("Slide", edit, "a")), () => (beginDrag({ clientX: 100, clientY: 0 }, document.body, args()), move(120))]) {
        resetUndoForTests();
        start();
        lose();
        edit();
        expect(steps()).toBe(2);
      }
    }
  });

  it("is ended by a move with no button held, for a drag and for a slide", () => {
    const hover = (): void => void document.dispatchEvent(Object.assign(ptr("pointermove", 300, 0), { buttons: 0 }));
    for (const start of [() => (slideDown(document.body), slide("Slide", edit, "a")), () => (beginDrag({ clientX: 100, clientY: 0 }, document.body, args()), move(120))]) {
      resetUndoForTests();
      start();
      hover();
      edit();
      expect(steps()).toBe(2);
    }
  });

  it("is not given a time limit by a key step taken during it", () => {
    beginDrag({ clientX: 100, clientY: 0 }, document.body, args());
    move(120);
    nudge(args(), 1, false);
    pause();
    move(140);
    up();
    expect(steps()).toBe(1);
  });
});

