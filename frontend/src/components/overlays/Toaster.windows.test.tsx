// The toast stack in two windows (plans/MULTI_WINDOW_PLAN.md step 5b): shown only in the window in use, moving over when the
// focus does, never lost, never in two live regions at once, and its actions work from wherever it shows.
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { trackDocument } from "../../lib/focusedDoc";
import { toast, useToasts } from "../../store/toasts";
import Toaster from "./Toaster";

type OtherWin = Window & typeof globalThis;
const offs: (() => void)[] = [];
afterEach(() => {
  cleanup();
  while (offs.length) offs.pop()?.();
  act(() => useToasts.setState({ toasts: [] }));
});

function setup() {
  const w = new JSDOM("<!doctype html><body><div id=host></div></body>").window as unknown as OtherWin;
  const untrack = trackDocument(w.document);
  offs.push(untrack);
  render(<Toaster />);
  render(<Toaster doc={w.document} />, { container: w.document.getElementById("host") as HTMLElement });
  const here = () => document.querySelectorAll(".qzk-toast").length;
  const there = () => w.document.querySelectorAll(".qzk-toast").length;
  const focus = (win: "main" | "other") => act(() => void (win === "main" ? document : w.document).dispatchEvent(new (win === "main" ? window : w).MouseEvent("pointerdown", { bubbles: true })));
  return { w, here, there, focus, untrack };
}

describe("the toast stack with two windows", () => {
  it("shows a toast in the window in use only, follows the focus, and goes to the main window when the other closes", () => {
    const { here, there, focus, untrack } = setup();
    act(() => void toast("Saved the plot", "ok"));
    expect([here(), there()]).toEqual([1, 0]);
    focus("other");
    expect([here(), there()]).toEqual([0, 1]);
    focus("main");
    expect([here(), there()]).toEqual([1, 0]);
    focus("other");
    act(() => untrack()); // its window closes
    expect([here(), there()]).toEqual([1, 0]);
  });

  it("keeps one live region speaking: only the stack in use holds a toast", () => {
    const { w, focus } = setup();
    act(() => void toast("One thing happened"));
    focus("other");
    const texts = [document, w.document].map((d) => [...d.querySelectorAll(".qzk-toaster")].map((t) => t.textContent).join(""));
    expect(texts.filter((t) => t.includes("One thing happened"))).toHaveLength(1);
  });

  it("an action works from the window it shows in", () => {
    const { w, focus, here, there } = setup();
    const run = vi.fn();
    act(() => void toast("Recovered a session", "info", { action: { label: "Append", onClick: run } }));
    focus("other");
    fireEvent.click(w.document.querySelector(".qzk-toast-action") as HTMLElement);
    expect(run).toHaveBeenCalledTimes(1);
    expect([here(), there()]).toEqual([0, 0]); // fired and dismissed
  });
});
