// Moving a tool out to a desktop window of its own and back (plans/MULTI_WINDOW_PLAN.md step 4), against a REAL
// second jsdom window (its own document, classes and window object), the way a `window.open("")` answer looks.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isModalOpen, listenForAppShortcuts } from "../../lib/appShortcuts";
import { useEscapeSurface } from "../../lib/escapeStack";
import { trackDocument, trackedDocs } from "../../lib/focusedDoc";
import { canPopOut, popOutOf } from "../../store/popouts";
import { useApp } from "../../store/useApp";
import { useToasts } from "../../store/toasts";
import ShortcutsDialog from "./ShortcutsDialog";
import { defaultToolWindowLayout } from "../../lib/toolwindow";
import { toolDockSnapshot } from "../../store/toolDock";
import ToolWindow from "./ToolWindow";

type OtherWin = Window & typeof globalThis;
const blank = () => new JSDOM("<!doctype html><html><head></head><body></body></html>", { url: "about:blank" }).window as unknown as OtherWin;

let w: OtherWin;
/** The window goes away as the shell does it: `closed` turns true and the page is hidden. */
const gone = () => {
  Object.defineProperty(w, "closed", { configurable: true, get: () => true });
  w.dispatchEvent(new w.Event("pagehide"));
};
const opens = vi.fn();
beforeEach(async () => {
  w = blank();
  opens.mockReset();
  opens.mockImplementation(() => w);
  vi.stubGlobal("open", opens);
});
afterEach(() => {
  popOutOf("t1")?.close();
  popOutOf("t2")?.close();
  cleanup();
  vi.unstubAllGlobals();
  useApp.getState().setShortcutsOpen(false);
});

async function openOut(id: string, title: string): Promise<void> {
  const { togglePopOut } = await import("../../store/popouts");
  togglePopOut(id, title);
  await waitFor(() => expect(popOutOf(id)).toBeDefined());
}

function Tool({ id = "t1", onEscape }: { id?: string; onEscape?: () => void }) {
  return (
    <ToolWindow id={id} title="Curve fit" onClose={() => undefined}>
      <input aria-label="Model" />
      {onEscape && <Probe onEscape={onEscape} />}
    </ToolWindow>
  );
}
function Probe({ onEscape }: { onEscape: () => void }) {
  useEscapeSurface("menu", () => (onEscape(), true));
  return null;
}

describe("a tool moved to a window of its own", () => {
  it("keeps a half-filled form: the same element, the same value, in the other window and back", async () => {
    render(<Tool />);
    const input = screen.getByLabelText("Model") as HTMLInputElement;
    await userEvent.type(input, "half-fil");
    const closed = vi.spyOn(w, "close");
    await openOut("t1", "Curve fit");
    await waitFor(() => expect(input.ownerDocument).toBe(w.document));
    expect(input.value).toBe("half-fil");
    expect(w.document.querySelector(".qzk-win-popped")).not.toBeNull();
    expect(w.document.title).toBe("Curve fit");
    await userEvent.type(input, "led"); // typing goes on out there
    expect(input.value).toBe("half-filled");
    fireEvent.click(w.document.querySelector('[aria-label="Bring Curve fit back"]') as HTMLElement);
    await waitFor(() => expect(input.ownerDocument).toBe(document));
    expect(input.value).toBe("half-filled");
    expect(document.querySelector(".qzk-win-popped")).toBeNull();
    expect(closed).toHaveBeenCalled();
  });

  it("offers the move on the title bar, with a one-sentence tooltip", () => {
    render(<Tool />);
    const btn = screen.getByLabelText("Move Curve fit to its own window");
    expect(btn.getAttribute("data-tip")).toBe("Move to its own window");
    expect(btn.getAttribute("data-tip-desc")).toMatch(/^[^.]+\.$/);
  });

  it("is offered on the Data and Analysis windows too (step 5a)", () => {
    render(<><ToolWindow id="data" title="Data" onClose={() => undefined}>x</ToolWindow><ToolWindow id="analysis" title="Analysis" onClose={() => undefined}>x</ToolWindow></>);
    expect(screen.getByLabelText("Move Data to its own window")).toBeTruthy();
    expect(screen.getByLabelText("Move Analysis to its own window")).toBeTruthy();
  });

  it("follows the theme and later changes, loads the page's styles, and shows tooltips in its own document", async () => {
    document.documentElement.setAttribute("data-theme", "light");
    const link = document.head.appendChild(document.createElement("link"));
    link.rel = "stylesheet";
    link.href = "http://localhost/a.css";
    render(<Tool />);
    await openOut("t1", "Curve fit");
    expect(w.document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(w.document.head.querySelector('link[href="http://localhost/a.css"]')).not.toBeNull();
    document.documentElement.setAttribute("data-theme", "dark");
    const later = document.head.appendChild(document.createElement("link"));
    later.rel = "stylesheet";
    later.href = "http://localhost/lazy.css";
    await waitFor(() => expect(w.document.documentElement.getAttribute("data-theme")).toBe("dark"));
    await waitFor(() => expect(w.document.head.querySelector('link[href="http://localhost/lazy.css"]')).not.toBeNull());
    const tip = w.document.querySelector("[data-tip]") as HTMLElement;
    act(() => void tip.dispatchEvent(new w.MouseEvent("mouseover", { bubbles: true })));
    await waitFor(() => expect(w.document.querySelector(".qz-tip")).not.toBeNull(), { timeout: 3000 });
    link.remove();
    later.remove();
    document.documentElement.removeAttribute("data-theme");
  });

  it("brings its own window forward instead of opening a second one, and takes the keyboard on moving", async () => {
    render(<Tool />);
    const focus = vi.spyOn(w, "focus");
    await openOut("t1", "Curve fit");
    expect(focus).toHaveBeenCalled();
    const { togglePopOut } = await import("../../store/popouts");
    focus.mockClear();
    const { openPopOut } = await import("./popOutHost");
    openPopOut("t1", "Curve fit"); // asked again while out
    expect(opens).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalled();
    void togglePopOut;
  });

  it("Escape in the window does not close the tool or the window, and the tool's Escape surfaces move with it", async () => {
    const seen = vi.fn();
    render(<Tool onEscape={seen} />);
    const closed = vi.spyOn(w, "close");
    await openOut("t1", "Curve fit");
    await waitFor(() => expect(w.document.querySelector(".qzk-win-popped")).not.toBeNull());
    (w.document.querySelector("input") as HTMLElement).focus();
    // registered in the new document: an Escape there reaches it, one in the main window does not
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
    expect(seen).not.toHaveBeenCalled();
    w.document.body.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await waitFor(() => expect(seen.mock.calls.length).toBe(1));
    expect(closed).not.toHaveBeenCalled();
    expect(popOutOf("t1")).toBeDefined();
    // back in the main window they register there again
    popOutOf("t1")?.close();
    await waitFor(() => expect(popOutOf("t1")).toBeUndefined());
    await act(async () => {}); // let the surfaces register in the main window again
    // Closing offered every surface in the window an Escape (its own cancel path): that call is not the one below.
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await waitFor(() => expect(seen.mock.calls.length).toBe(3)); // a menu claims it one task later
  });
});

describe("a tool's state out there", () => {
  it("a collapsed tool is open while it is out and collapsed again where it was", async () => {
    useApp.setState({ toolWindowLayout: { t1: { ...defaultToolWindowLayout(20, 20, 360), collapsed: true } } });
    render(<Tool />);
    expect(document.querySelector(".qzk-win-body")).toBeNull(); // collapsed: no body
    await openOut("t1", "Curve fit");
    await waitFor(() => expect(w.document.querySelector(".qzk-win-body")).not.toBeNull()); // out: open, not an empty window
    expect(useApp.getState().toolWindowLayout.t1.collapsed).toBe(true); // what is stored is untouched
    popOutOf("t1")?.close();
    await waitFor(() => expect(document.querySelector(".qzk-win-body")).toBeNull());
    useApp.setState({ toolWindowLayout: {} });
  });

  it("has no move hint on its title bar and offers Bring back, not Dock or Collapse, in its title menu", async () => {
    render(<Tool />);
    await openOut("t1", "Curve fit");
    const bar = await waitFor(() => w.document.querySelector(".qzk-win-title") as HTMLElement);
    expect(bar.getAttribute("title")).toBeNull();
    w.document.dispatchEvent(new w.MouseEvent("pointerdown", { bubbles: true })); // the window is the focused one
    fireEvent.contextMenu(bar, { clientX: 5, clientY: 5 });
    await waitFor(() => expect(w.document.querySelector(".qzk-ctx")).not.toBeNull());
    const item = w.document.querySelector(".qzk-ctx") as HTMLElement;
    const labels = [...item.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).toContain("Bring back");
    expect(labels.join("|")).not.toMatch(/Collapse|Expand|Dock|Float/);
  });

  it("a tool docked in the side column leaves it when it goes out and docks again when it comes back", async () => {
    useApp.setState({ layoutMode: "classic" });
    vi.stubGlobal("innerWidth", 2400); // room for the side column
    render(<ToolWindow id="t2" title="Docked tool" dockable onClose={() => undefined}><p>x</p></ToolWindow>);
    expect(toolDockSnapshot().owner).toBe("t2");
    await openOut("t2", "Docked tool");
    await waitFor(() => expect(toolDockSnapshot().owner).not.toBe("t2"));
    popOutOf("t2")?.close();
    await waitFor(() => expect(toolDockSnapshot().owner).toBe("t2"));
  });

  it("a docked tool closed with the X out there opens docked again", async () => {
    useApp.setState({ layoutMode: "classic" });
    vi.stubGlobal("innerWidth", 2400);
    const { rerender } = render(<ToolWindow id="t4" title="Docked tool" dockable onClose={() => undefined}><p>x</p></ToolWindow>);
    expect(toolDockSnapshot().owner).toBe("t4");
    await openOut("t4", "Docked tool");
    await waitFor(() => expect(toolDockSnapshot().owner).not.toBe("t4"));
    rerender(<></>); // the X out there: the tool closes
    await waitFor(() => expect(popOutOf("t4")).toBeUndefined());
    expect(JSON.parse(localStorage.getItem("qz.toolDock") ?? "{}").floating ?? []).not.toContain("t4");
    render(<ToolWindow id="t4" title="Docked tool" dockable onClose={() => undefined}><p>x</p></ToolWindow>);
    expect(toolDockSnapshot().owner).toBe("t4");
  });

  it("says what its X does out there: closes the tool and its window", async () => {
    render(<Tool />);
    await openOut("t1", "Curve fit");
    const x = await waitFor(() => w.document.querySelector(".qzk-win-close") as HTMLElement);
    expect(x.getAttribute("title")).toBe("Close Curve fit and this window.");
  });
});

describe("a frame that hands the window over", () => {
  it("does not close it when it unmounts after another frame of the same tool took its place (a floating layout window going away)", async () => {
    const closed = vi.spyOn(w, "close");
    const { rerender } = render(<><Tool /></>);
    await openOut("t1", "Curve fit");
    // the second frame (the layout's classic frame) comes up, then the first (the layout's floating window) goes
    rerender(<><Tool /><ToolWindow id="t1" title="Curve fit" onClose={() => undefined}><span>b</span></ToolWindow></>);
    await waitFor(() => expect(popOutOf("t1")?.holder?.isConnected).toBe(true));
    rerender(<ToolWindow id="t1" title="Curve fit" onClose={() => undefined}><span>b</span></ToolWindow>);
    await new Promise((r) => setTimeout(r, 30));
    expect(popOutOf("t1")).toBeDefined();
    expect(closed.mock.calls.length).toBe(0);
  });
});

describe("closing the desktop window", () => {
  it("by its own X brings the tool back and drops the document", async () => {
    render(<Tool />);
    const input = screen.getByLabelText("Model") as HTMLInputElement;
    await userEvent.type(input, "keep");
    await openOut("t1", "Curve fit");
    expect(trackedDocs()).toContain(w.document);
    act(() => void gone());
    await waitFor(() => expect(popOutOf("t1")).toBeUndefined());
    expect(input.ownerDocument).toBe(document);
    expect(input.value).toBe("keep");
    expect(trackedDocs()).not.toContain(w.document);
  });

  it("with a dialog standing in it cancels the dialog, so the main window is not left inert or without shortcuts", async () => {
    render(
      <>
        <Tool />
        <ShortcutsDialog />
      </>,
    );
    await openOut("t1", "Curve fit");
    w.document.dispatchEvent(new w.MouseEvent("pointerdown", { bubbles: true })); // the window is the focused one
    act(() => useApp.getState().setShortcutsOpen(true));
    expect(w.document.querySelector('[role="dialog"]:not(.qzk-win)')).not.toBeNull();
    expect(isModalOpen()).toBe(true);
    act(() => void gone());
    await waitFor(() => expect(popOutOf("t1")).toBeUndefined());
    expect(useApp.getState().shortcutsOpen).toBe(false); // its own cancel path ran
    expect(isModalOpen()).toBe(false);
    expect(document.querySelectorAll("[inert]").length).toBe(0);
  });

  it("when the tool itself closes while out, the window closes with it", async () => {
    const { rerender } = render(<Tool />);
    const closed = vi.spyOn(w, "close");
    await openOut("t1", "Curve fit");
    rerender(<></>);
    await waitFor(() => expect(closed.mock.calls.length).toBeGreaterThan(0));
    expect(popOutOf("t1")).toBeUndefined();
  });
});

describe("a window that has already closed", () => {
  it("no longer has a view, and dropping it must not strip the main window's shortcuts", () => {
    const handler = vi.fn();
    const off = listenForAppShortcuts(handler);
    const untrack = trackDocument(w.document);
    Object.defineProperty(w.document, "defaultView", { configurable: true, get: () => null }); // as a closed window answers
    untrack();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true }));
    expect(handler).toHaveBeenCalledTimes(1);
    off();
  });
});

describe("where a second window cannot be opened", () => {
  it("says so in one sentence and hides the button, leaving nothing open", async () => {
    opens.mockImplementation(() => null);
    render(<Tool />);
    const { togglePopOut } = await import("../../store/popouts");
    togglePopOut("t1", "Curve fit");
    await waitFor(() => expect(useToasts.getState().toasts.some((t) => /cannot open a separate window/.test(t.msg))).toBe(true));
    expect(canPopOut()).toBe(false);
    expect(popOutOf("t1")).toBeUndefined();
    expect(screen.queryByLabelText(/to its own window/)).toBeNull();
  });
});
