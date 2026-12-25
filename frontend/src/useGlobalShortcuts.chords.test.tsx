// The Ctrl/Cmd chords and F1 (redesign 6.6): what each runs, and when a key is
// left alone. The table is lib/chords; the bodies are the palette's commands.

import { fireEvent, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { holdModal } from "./lib/appShortcuts";
import { CHORDS, claimChord } from "./lib/chords";
import type { DataStruct, Dataset } from "./lib/types";
import { useHelp } from "./store/help";
import { useApp } from "./store/useApp";
import { useGlobalShortcuts } from "./useGlobalShortcuts";

const desktop = vi.hoisted(() => ({ on: false }));
vi.mock("./lib/desktopBridge", async (orig) => ({
  ...(await orig<typeof import("./lib/desktopBridge")>()),
  hasDesktopShell: () => desktop.on,
}));

const data: DataStruct = { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} };
const ds = (id: string) => ({ id, name: `${id}.dat`, data }) as unknown as Dataset;

beforeEach(() => {
  desktop.on = false;
  document.body.replaceChildren();
  useHelp.getState().closeHelp();
  useApp.setState({ datasets: [ds("a"), ds("b")], activeId: "a", selectedIds: [], history: [], future: [], searchOpen: false });
});

/** Press Ctrl+`key` on `target`; true when the app claimed it (preventDefault). */
function press(key: string, target: Element = document.body, init: KeyboardEventInit = {}): boolean {
  return !fireEvent.keyDown(target, { key, ctrlKey: true, cancelable: true, ...init });
}

function add(tag: string, parent: Element = document.body): HTMLElement {
  return parent.appendChild(document.createElement(tag));
}

function mount(): void {
  renderHook(() => useGlobalShortcuts());
}

describe("chords run their command", () => {
  it("F1 opens Help, with no modifier", async () => {
    mount();
    expect(press("F1", document.body, { ctrlKey: false })).toBe(true);
    await waitFor(() => expect(useHelp.getState().open).toBe(true));
  });

  it("Ctrl+F and Ctrl+Shift+F open Find in project", async () => {
    mount();
    expect(press("f")).toBe(true);
    await waitFor(() => expect(useApp.getState().searchOpen).toBe(true));
    useApp.setState({ searchOpen: false });
    expect(press("F", document.body, { shiftKey: true })).toBe(true);
    await waitFor(() => expect(useApp.getState().searchOpen).toBe(true));
  });

  it("Ctrl+A selects every dataset", async () => {
    mount();
    expect(press("a")).toBe(true);
    await waitFor(() => expect(useApp.getState().selectedIds).toEqual(["a", "b"]));
  });

  it("Ctrl+D duplicates the one selected dataset, as one undo step", async () => {
    useApp.setState({ selectedIds: ["b"] });
    mount();
    expect(press("d")).toBe(true);
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(3));
    expect(useApp.getState().datasets.map((d) => d.name).filter((n) => n.startsWith("b"))).toHaveLength(2);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().datasets).toHaveLength(2);
  });
});

describe("a chord is left alone", () => {
  it("while typing in a text box, a text area or a select", () => {
    for (const tag of ["input", "textarea", "select"]) {
      const field = add(tag);
      for (const [key, id] of Object.entries(CHORDS)) {
        const e = new KeyboardEvent("keydown", { key: key.replace("+", ""), ctrlKey: key !== "F1", shiftKey: key.startsWith("+"), cancelable: true });
        Object.defineProperty(e, "target", { value: field });
        expect(claimChord(e), `${key} in ${tag}`).toBeNull();
        // Open and F1 are still swallowed: the browser's own file window or help tab must not appear.
        expect(e.defaultPrevented, `${key} in ${tag}`).toBe(id === "open-workspace" || key === "F1");
      }
    }
  });

  it("when a closer handler (a grid, the Library tree) already took it", () => {
    const e = new KeyboardEvent("keydown", { key: "d", ctrlKey: true, cancelable: true });
    Object.defineProperty(e, "target", { value: document.body });
    e.preventDefault();
    expect(claimChord(e)).toBeNull();
  });

  it("while a modal dialog is open", async () => {
    const modal = {};
    holdModal(modal, true);
    try {
      mount();
      expect(press("a")).toBe(false);
    } finally {
      holdModal(modal, false);
    }
    expect(useApp.getState().selectedIds).toEqual([]);
  });

  it("Ctrl+A keeps its native meaning outside the Library and the empty page", () => {
    mount();
    const report = add("div");
    expect(press("a", add("button", report))).toBe(false);
    const library = add("div");
    library.className = "qzk-library";
    expect(press("a", add("button", library))).toBe(true);
  });

  it("Ctrl+Shift+C in a worksheet grid opens nothing, and not the browser's inspector either", async () => {
    mount();
    const grid = add("div");
    grid.setAttribute("role", "grid");
    expect(press("C", add("div", grid), { shiftKey: true })).toBe(true);
    await vi.dynamicImportSettled();
    expect(document.querySelector("[role=menu]")).toBeNull();
  });

  it("Ctrl+D does not duplicate from inside a tool window", () => {
    mount();
    const tool = add("div");
    tool.setAttribute("data-tool-window", "x");
    press("d", add("button", tool));
    expect(useApp.getState().datasets).toHaveLength(2);
  });

  it("AltGr (Ctrl+Alt) combinations are not chords", () => {
    mount();
    expect(press("e", document.body, { altKey: true })).toBe(false);
  });

  it("Ctrl+N belongs to the browser in a tab, and to the app when installed", () => {
    mount();
    expect(press("n")).toBe(false);
    desktop.on = true;
    expect(press("n")).toBe(true);
  });
});
