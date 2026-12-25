import { afterEach, describe, expect, it, vi } from "vitest";

import { pendingViews, settleViews } from "../../lib/pendingView";
import { attachAxisGestures, type AxisAdapter } from "./axisGestureDom";

/** A stage with one X axis strip over a 0..100 scale, 100 px wide. */
function setup() {
  const stage = document.body.appendChild(document.createElement("div"));
  const root = stage.appendChild(document.createElement("div"));
  const over = root.appendChild(document.createElement("div"));
  const el = root.appendChild(document.createElement("div"));
  el.className = "u-axis";
  Object.defineProperty(over, "clientWidth", { value: 100 });
  const x = { min: 0, max: 100 };
  const u = {
    root, over, axes: [{ scale: "x", _el: el }], series: [], hooks: {}, scales: { x },
    posToVal: (px: number) => x.min + (px / 100) * (x.max - x.min),
    batch: (fn: () => void) => fn(),
    setScale: (_k: string, r: { min: number; max: number }) => Object.assign(x, r),
  };
  const commit = vi.fn();
  const wheelPref = { on: true };
  const page = { imported: false };
  const announce = vi.fn();
  const adapter = { plots: () => [u], enabled: () => true, domain: () => "any", name: () => "X axis", wheelEnabled: () => wheelPref.on, imported: () => page.imported, commit, open: vi.fn(), announce } as unknown as AxisAdapter;
  return { el, commit, announce, wheelPref, page, detach: attachAxisGestures(stage, adapter) };
}

const wheel = (el: Element) => el.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true }));

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("Home on a focused axis", () => {
  const home = (el: Element) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }));

  it("announces what the commit says where 'autoscaled' would be wrong", () => {
    const { el, commit, announce, page, detach } = setup();
    home(el);
    expect(announce).toHaveBeenLastCalledWith("X axis autoscaled");
    page.imported = true;
    commit.mockReturnValue("X axis back to the imported range");
    home(el);
    expect(announce).toHaveBeenLastCalledWith("X axis back to the imported range");
    el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(el.getAttribute("aria-label")).toContain("Home returns to the imported range");
    detach();
  });
});

describe("a wheel burst on an axis", () => {
  it("commits once, after it goes idle, and never scrolls the page", () => {
    vi.useFakeTimers();
    const { el, commit, detach } = setup();
    expect(wheel(el)).toBe(false); // default prevented
    wheel(el);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit.mock.calls[0].slice(1, 2)).toEqual(["x"]);
    detach();
  });

  it("does nothing with Mouse wheel set to Off: the page keeps the wheel", () => {
    vi.useFakeTimers();
    const { el, commit, wheelPref, detach } = setup();
    wheelPref.on = false;
    expect(wheel(el)).toBe(true); // not prevented
    vi.advanceTimersByTime(500);
    expect(commit).not.toHaveBeenCalled();
    detach();
  });

  it.each([
    ["a press elsewhere", () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))],
    ["Ctrl+Z", () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }))],
  ])("commits before %s acts", (_name, act) => {
    vi.useFakeTimers();
    const { el, commit, detach } = setup();
    wheel(el);
    act();
    expect(commit).toHaveBeenCalledTimes(1);
    detach();
  });

  it("stays one step while Ctrl is held down and repeats", () => {
    vi.useFakeTimers();
    const { el, commit, detach } = setup();
    for (let n = 0; n < 4; n++) {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Control", ctrlKey: true, repeat: n > 0, bubbles: true }));
      el.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true }));
    }
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(commit).toHaveBeenCalledTimes(1);
    detach();
  });

  it("commits before a plain shortcut elsewhere runs, but not on a key for its own axis", () => {
    vi.useFakeTimers();
    const { el, commit, detach } = setup();
    wheel(el);
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "+", bubbles: true }));
    expect(commit).toHaveBeenCalledTimes(0);
    let seen = -1;
    document.body.addEventListener("keydown", () => (seen = commit.mock.calls.length), { once: true });
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(seen).toBe(1);
    detach();
  });

  it.each([
    ["a plain letter", { key: "a" }],
    ["Alt+Left", { key: "ArrowLeft", altKey: true }],
  ])("commits before %s on its own axis runs", (_name, init) => {
    vi.useFakeTimers();
    const { el, commit, detach } = setup();
    wheel(el);
    let seen = -1;
    document.addEventListener("keydown", () => (seen = commit.mock.calls.length), { once: true });
    el.dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true }));
    expect(seen).toBe(1);
    detach();
  });

  it("keeps a pan burst open for its own arrows", () => {
    vi.useFakeTimers();
    const { el, commit, detach } = setup();
    for (let n = 0; n < 3; n++) el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(commit).toHaveBeenCalledTimes(1);
    detach();
  });
});

describe("an unfinished gesture on an axis (lib/pendingView)", () => {
  it("a burst is recorded when settled, dropped when its graph is gone, and once either way", () => {
    vi.useFakeTimers();
    const { el, commit, detach } = setup();
    wheel(el);
    settleViews();
    expect(commit).toHaveBeenCalledTimes(1);
    wheel(el);
    settleViews(true);
    vi.runAllTimers();
    expect(commit).toHaveBeenCalledTimes(1);
    expect(pendingViews.size).toBe(0);
    detach();
  });

  it("arrows held on a focused axis stay one burst", () => {
    vi.useFakeTimers();
    const { el, commit, detach } = setup();
    for (let i = 0; i < 5; i++) el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    expect(commit).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(commit).toHaveBeenCalledTimes(1);
    detach();
  });

  it("a held drag answers that it cannot end yet, and lets go when its graph is gone", () => {
    const { el, commit, detach } = setup();
    const mouse = (type: string, x: number, on: EventTarget = document) => on.dispatchEvent(new MouseEvent(type, { clientX: x, button: 0, bubbles: true, cancelable: true }));
    mouse("mousedown", 50, el);
    expect(settleViews()).toBe(false);
    mouse("mousemove", 70);
    expect(settleViews()).toBe(true);
    expect(settleViews(true)).toBe(false);
    mouse("mouseup", 70);
    expect(commit).not.toHaveBeenCalled();
    expect(pendingViews.size).toBe(0);
    detach();
  });
});
