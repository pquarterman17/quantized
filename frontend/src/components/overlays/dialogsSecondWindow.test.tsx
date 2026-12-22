// Dialogs, the inert background and Escape in a REAL second window,
// plans/MULTI_WINDOW_PLAN.md step 3, part 3. A dialog opens in the window that
// was focused when it was asked for; every other document is inert meanwhile;
// Escape walks only the surfaces of the document it was pressed in.
import { act, cleanup, render } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { pushEscapeSurface } from "../../lib/escapeStack";
import { trackDocument } from "../../lib/focusedDoc";
import { useApp } from "../../store/useApp";
import ShortcutsDialog from "./ShortcutsDialog";

type OtherWin = Window & typeof globalThis;
const otherWindow = () => new JSDOM("<!doctype html><body><div id=app>other</div></body>").window as unknown as OtherWin;

const offs: (() => void)[] = [];
afterEach(() => {
  act(() => useApp.getState().setShortcutsOpen(false));
  cleanup();
  while (offs.length) offs.pop()?.();
});

function focus(w: OtherWin): void {
  offs.push(trackDocument(w.document));
  w.document.dispatchEvent(new w.MouseEvent("pointerdown", { bubbles: true }));
}
const escape = (w: OtherWin) => w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

describe("a dialog in a second window", () => {
  it("opens there, takes focus there, makes the main window inert, and closes on Escape pressed there", () => {
    const w = otherWindow();
    focus(w);
    document.body.innerHTML = '<div id="main-app"><button>main</button></div>';
    render(<ShortcutsDialog />, { container: document.getElementById("main-app")!.appendChild(document.createElement("div")) });
    act(() => useApp.getState().setShortcutsOpen(true));
    const dlg = w.document.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dlg).not.toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(w.document.activeElement && dlg!.contains(w.document.activeElement)).toBe(true); // focus went in, in its own window
    expect(document.getElementById("main-app")!.hasAttribute("inert")).toBe(true); // the other window cannot be used meanwhile
    act(() => void escape(w));
    expect(useApp.getState().shortcutsOpen).toBe(false);
    expect(w.document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.getElementById("main-app")!.hasAttribute("inert")).toBe(false);
  });

  it("a dialog in the main window makes the other window inert", () => {
    const w = otherWindow();
    offs.push(trackDocument(w.document));
    render(<ShortcutsDialog />);
    act(() => useApp.getState().setShortcutsOpen(true));
    expect((w.document.getElementById("app") as HTMLElement).hasAttribute("inert")).toBe(true);
    act(() => useApp.getState().setShortcutsOpen(false));
    expect((w.document.getElementById("app") as HTMLElement).hasAttribute("inert")).toBe(false);
  });
});

describe("Escape stacks, one per document", () => {
  it("an Escape pressed in one window reaches only that window's surfaces", () => {
    vi.useFakeTimers();
    try {
      const w = otherWindow();
      focus(w);
      const inOther = vi.fn(() => true);
      const offOther = pushEscapeSurface("window", inOther); // registered while `w` is focused: it stands in `w`
      w.document.dispatchEvent(new w.MouseEvent("pointerdown", { bubbles: true }));
      document.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); // the main window is focused now
      const inMain = vi.fn(() => true);
      const offMain = pushEscapeSurface("window", inMain);
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      vi.runAllTimers();
      expect(inMain).toHaveBeenCalledTimes(1);
      expect(inOther).not.toHaveBeenCalled();
      w.document.body.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      vi.runAllTimers();
      expect(inOther).toHaveBeenCalledTimes(1);
      expect(inMain).toHaveBeenCalledTimes(1);
      offOther();
      offMain();
    } finally {
      vi.useRealTimers();
    }
  });
});
