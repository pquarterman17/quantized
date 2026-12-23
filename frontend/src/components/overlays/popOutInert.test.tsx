// A document tracked or dropped while a modal dialog is open (a tool moved out or back with a dialog up): the inert
// background walks again, so the new window is not left usable behind the dialog and the dropped one leaves no mark.
import { act, cleanup, render } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it } from "vitest";

import { trackDocument } from "../../lib/focusedDoc";
import { useApp } from "../../store/useApp";
import ShortcutsDialog from "./ShortcutsDialog";

afterEach(() => {
  act(() => useApp.getState().setShortcutsOpen(false));
  cleanup();
});

describe("modalInert and a document that comes or goes while a dialog is open", () => {
  it("marks a document tracked later, and lifts the mark when it is dropped", () => {
    const w = new JSDOM("<!doctype html><body><div id=app>x</div></body>").window;
    render(<ShortcutsDialog />);
    act(() => useApp.getState().setShortcutsOpen(true));
    const app = w.document.getElementById("app") as HTMLElement;
    expect(app.hasAttribute("inert")).toBe(false); // not tracked yet
    const untrack = trackDocument(w.document);
    expect(app.hasAttribute("inert")).toBe(true);
    untrack();
    expect(app.hasAttribute("inert")).toBe(false);
  });
});
