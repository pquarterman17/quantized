// What opens over a plot or a tool that is in a desktop window of its own must open IN that window and fit IT, not the
// main window (found on two real monitors: the axis popup's OK and Apply lay below the edge of a separate Style window,
// and the type-in-place box opened in the main window, on the other screen). Against a real second jsdom window.
import { act, cleanup, render } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { useRef } from "react";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { markFocused, trackDocument } from "../../lib/focusedDoc";
import { closeInPlaceText, openInPlaceText } from "../../store/inPlaceText";
import { useDialogFit } from "./figuredialogs/useDialogFit";
import InPlaceTextEditor from "./InPlaceTextEditor";

let win: Window & typeof globalThis;
let untrack: () => void;
beforeEach(() => {
  win = new JSDOM("<!doctype html><html><body></body></html>", { url: "about:blank" }).window as unknown as typeof win;
  Object.defineProperty(win, "innerHeight", { configurable: true, writable: true, value: 500 });
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 1000 });
  untrack = trackDocument(win.document);
});
afterEach(() => {
  act(closeInPlaceText);
  cleanup();
  untrack();
});

function Popup({ doc }: { doc: Document }) {
  const dlg = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useDialogFit(dlg, body, true);
  const measured = (el: HTMLDivElement | null) => {
    if (el) Object.defineProperty(el, "offsetHeight", { configurable: true, value: 460 });
    dlg.current = el;
  };
  return createPortal(<div ref={measured} data-testid="popup"><div ref={body} /></div>, doc.body);
}
const top = (doc: Document) => parseFloat(doc.querySelector<HTMLElement>("[data-testid=popup]")!.style.top);

describe("a popup in a second window", () => {
  it("is placed by that window's height, so its buttons stay inside", () => {
    render(<Popup doc={win.document} />);
    expect(top(win.document) + 460).toBeLessThanOrEqual(500 - 16);
  });

  it("follows that window's own resize", () => {
    render(<Popup doc={win.document} />);
    win.innerHeight = 900;
    act(() => void win.dispatchEvent(new win.Event("resize")));
    expect(top(win.document)).toBe(162); // 18 % of 900
  });

  it("in the main window still uses the main height", () => {
    render(<Popup doc={document} />);
    expect(top(document)).toBe(180);
  });
});

describe("typing in place", () => {
  const spec = (onCommit: (t: string) => void) => ({ box: { left: 5, top: 50, width: 80, height: 20 }, text: "Counts", label: "Y axis title", onCommit });
  const field = (doc: Document) => doc.querySelector<HTMLInputElement>("[data-testid=inplace-text-input]");

  it("opens in the window the user is in, and commits from there", () => {
    const commit = vi.fn();
    markFocused(win.document);
    render(<InPlaceTextEditor />);
    act(() => openInPlaceText(spec(commit)));
    expect(field(document)).toBeNull();
    const el = field(win.document)!;
    expect(win.document.activeElement).toBe(el);
    el.value = "Intensity";
    act(() => void el.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    expect(commit).toHaveBeenCalledExactlyOnceWith("Intensity");
    expect(field(win.document)).toBeNull();
  });

  it("opens in the main window when that is where the user is", () => {
    render(<InPlaceTextEditor />);
    act(() => openInPlaceText(spec(() => undefined)));
    expect(field(document)).not.toBeNull();
    expect(field(win.document)).toBeNull();
  });
});
