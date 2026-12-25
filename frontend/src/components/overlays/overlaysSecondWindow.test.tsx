// Overlays in a REAL second window (a separate jsdom window with its own
// document, classes and viewport), plans/MULTI_WINDOW_PLAN.md step 3, part 2:
// a menu, a tooltip and a list open in, and listen in, the window of the
// element that asked for them, not the main window.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { trackDocument } from "../../lib/focusedDoc";
import IconSelect from "../primitives/IconSelect";
import ContextMenu from "./ContextMenu";
import TooltipLayer, { loadTooltips } from "./TooltipLayer";

// The delegate is its own chunk: fetched first, a layer attaches as it mounts.
beforeAll(() => loadTooltips());

type OtherWin = Window & typeof globalThis;
const otherWindow = () => new JSDOM("<!doctype html><body><div id=host></div></body>").window as unknown as OtherWin;

const offs: (() => void)[] = [];
afterEach(() => {
  cleanup();
  while (offs.length) offs.pop()?.();
});

/** The user pressed in `w`: it is the focused window. */
function focus(w: OtherWin): void {
  offs.push(trackDocument(w.document));
  w.document.dispatchEvent(new w.MouseEvent("pointerdown", { bubbles: true }));
}

describe("overlays in a second window", () => {
  it("a context menu opens in the focused window and closes on Escape and outside presses there", () => {
    const w = otherWindow();
    focus(w);
    const onClose = vi.fn();
    render(<ContextMenu x={10} y={10} items={[{ label: "Do it", run: () => undefined }]} onClose={onClose} />);
    expect(w.document.querySelector(".qzk-ctx")).not.toBeNull();
    expect(document.querySelector(".qzk-ctx")).toBeNull();
    w.document.body.dispatchEvent(new w.MouseEvent("mousedown", { bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
    // a press in the MAIN window is not this menu's
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("a tooltip delegate listens in, and shows its tip in, its own document", async () => {
    const w = otherWindow();
    const host = w.document.getElementById("host") as HTMLElement;
    host.innerHTML = '<button id="b" data-tip="Zoom">z</button>';
    render(<TooltipLayer doc={w.document} />);
    act(() => void w.document.getElementById("b")!.dispatchEvent(new w.MouseEvent("mouseover", { bubbles: true })));
    await waitFor(() => expect(w.document.querySelector(".qz-tip")).not.toBeNull(), { timeout: 3000 });
    expect(document.querySelector(".qz-tip")).toBeNull();
  });

  it("an icon list opens beside its button, in the button's window", async () => {
    const w = otherWindow();
    const container = w.document.getElementById("host") as HTMLElement;
    render(<IconSelect options={[{ value: "a", label: "Alpha", icon: null }, { value: "b", label: "Beta", icon: null }]} value="a" onChange={() => undefined} aria-label="pick" />, { container });
    const btn = container.querySelector("button") as HTMLButtonElement;
    fireEvent.click(btn);
    await waitFor(() => expect(w.document.querySelector('[role="listbox"]')).not.toBeNull());
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(screen.queryAllByRole("listbox")).toHaveLength(0); // the main window's queries see none
  });
});
