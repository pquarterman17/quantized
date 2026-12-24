import { afterEach, describe, expect, it, vi } from "vitest";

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
  const announce = vi.fn();
  const adapter = { plots: () => [u], enabled: () => true, domain: () => "any", name: () => "X axis", wheelEnabled: () => wheelPref.on, commit, open: vi.fn(), announce } as unknown as AxisAdapter;
  return { el, commit, announce, wheelPref, detach: attachAxisGestures(stage, adapter) };
}

const wheel = (el: Element) => el.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true }));

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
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
});
