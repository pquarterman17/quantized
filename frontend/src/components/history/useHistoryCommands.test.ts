// MAIN_PLAN #9 (undo/redo) — the command-registry + keyboard layer. The
// slice mechanics (recordHistory/undo/redo/depth/restore-guards) are
// covered in store/history.test.ts; this file covers only what this hook
// itself owns: publishing "Undo <label>" / "Redo <label>" into the shared
// registry (reactively, tracking the live stack top), the Ctrl+Z /
// Ctrl+Shift+Z key handling, the isEditing guard, and the empty-stack toast.

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { trackDocument } from "../../lib/focusedDoc";
import { useCommands } from "../../store/commands";
import { useToasts } from "../../store/toasts";
import { warmUndoRoute } from "../../store/undoRouteLazy";
import { useApp } from "../../store/useApp";
import { useHistoryCommands } from "./useHistoryCommands";

function action(id: string) {
  const a = useCommands.getState().menuCommands.find((c) => c.id === id);
  if (!a) throw new Error(`no published action ${id}`);
  return a;
}

function press(key: string, opts: { ctrl?: boolean; meta?: boolean; shift?: boolean } = {}, target?: EventTarget) {
  const e = new KeyboardEvent("keydown", {
    key,
    ctrlKey: !!opts.ctrl,
    metaKey: !!opts.meta,
    shiftKey: !!opts.shift,
    bubbles: true,
    cancelable: true,
  });
  (target ?? window).dispatchEvent(e);
}

const raw = { time: [1, 2, 3], values: [[10], [20], [30]], labels: ["m"], units: ["emu"], metadata: {} };

beforeEach(() => {
  useApp.setState({
    datasets: [],
    activeId: null,
    selectedIds: [],
    worksheetId: null,
    originFigures: [],
    reports: [],
    figureDocs: [],
    history: [],
    future: [],
    viewHistory: [],
    viewFuture: [],
    xLim: null,
    yLim: null,
  });
  useCommands.setState({ menuCommands: [] });
  useToasts.setState({ toasts: [] });
});
afterEach(() => {
  useCommands.setState({ menuCommands: [] });
});

describe("useHistoryCommands — published registry entries", () => {
  it("publishes Undo/Redo in the Edit group, plain-labeled on an empty stack", () => {
    renderHook(() => useHistoryCommands());
    expect(action("history-undo").label).toBe("Undo");
    expect(action("history-redo").label).toBe("Redo");
    expect(action("history-undo").group).toBe("Edit");
    expect(action("history-redo").group).toBe("Edit");
  });

  it("re-publishes with the live stack-top label once an action is recorded", () => {
    renderHook(() => useHistoryCommands());
    act(() => {
      useApp.getState().addDataset({ id: "d1", name: "a", data: raw });
    });
    expect(action("history-undo").label).toBe("Undo add dataset a");

    act(() => action("history-undo").run());
    expect(action("history-redo").label).toBe("Redo add dataset");
  });

  it("renames the entry without rendering its host again, which would redraw every plot window", async () => {
    await warmUndoRoute();
    let renders = 0;
    renderHook(() => (renders++, useHistoryCommands()));
    act(() => useApp.getState().recordView({ xLim: [0, 4], yLim: null }, { xLim: [1, 2], yLim: null }));
    expect(action("history-undo").label).toBe("Undo zoom");
    expect(renders).toBe(1);
  });

  it("coexists with another registry publisher (MAIN_PLAN #9 multi-source merge) — publishing history commands never clobbers a pre-existing 'windows' source", () => {
    useCommands.getState().setMenuCommands("windows", [
      { id: "window-new", group: "Window", label: "New Graph Window", run: () => {} },
    ]);
    renderHook(() => useHistoryCommands());
    const ids = useCommands.getState().menuCommands.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["window-new", "history-undo", "history-redo"]));
  });
});

describe("useHistoryCommands — run behavior", () => {
  it("Undo on an empty stack toasts 'nothing to undo' and touches nothing", () => {
    renderHook(() => useHistoryCommands());
    act(() => action("history-undo").run());
    expect(useToasts.getState().toasts.some((t) => t.msg === "nothing to undo")).toBe(true);
  });

  it("Redo on an empty stack toasts 'nothing to redo'", () => {
    renderHook(() => useHistoryCommands());
    act(() => action("history-redo").run());
    expect(useToasts.getState().toasts.some((t) => t.msg === "nothing to redo")).toBe(true);
  });

  it("Undo with an entry present calls the store action and confirms via toast", () => {
    renderHook(() => useHistoryCommands());
    act(() => {
      useApp.getState().addDataset({ id: "d1", name: "a", data: raw });
    });
    act(() => action("history-undo").run());
    expect(useApp.getState().datasets).toHaveLength(0);
    expect(useToasts.getState().toasts.some((t) => t.msg.includes("add dataset"))).toBe(true);
  });
});

describe("useHistoryCommands — keyboard shortcuts", () => {
  it("Ctrl+Z triggers undo", () => {
    renderHook(() => useHistoryCommands());
    act(() => {
      useApp.getState().addDataset({ id: "d1", name: "a", data: raw });
    });
    act(() => press("z", { ctrl: true }));
    expect(useApp.getState().datasets).toHaveLength(0);
  });

  it("Cmd+Z (macOS) triggers undo", () => {
    renderHook(() => useHistoryCommands());
    act(() => {
      useApp.getState().addDataset({ id: "d1", name: "a", data: raw });
    });
    act(() => press("z", { meta: true }));
    expect(useApp.getState().datasets).toHaveLength(0);
  });

  it("Ctrl+Shift+Z triggers redo", () => {
    renderHook(() => useHistoryCommands());
    act(() => {
      useApp.getState().addDataset({ id: "d1", name: "a", data: raw });
    });
    act(() => press("z", { ctrl: true })); // undo
    expect(useApp.getState().datasets).toHaveLength(0);
    act(() => press("z", { ctrl: true, shift: true })); // redo
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("Ctrl+Y triggers redo too (Windows convention)", () => {
    renderHook(() => useHistoryCommands());
    act(() => {
      useApp.getState().addDataset({ id: "d1", name: "a", data: raw });
    });
    act(() => press("z", { ctrl: true })); // undo
    expect(useApp.getState().datasets).toHaveLength(0);
    act(() => press("y", { ctrl: true })); // redo
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("never intercepts Ctrl+Z while focus is in an input/textarea/contentEditable — native text undo keeps working", () => {
    renderHook(() => useHistoryCommands());
    act(() => {
      useApp.getState().addDataset({ id: "d1", name: "a", data: raw });
    });
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    act(() => press("z", { ctrl: true }, input));
    // Not intercepted: the dataset is still there (undo never ran).
    expect(useApp.getState().datasets).toHaveLength(1);
    document.body.removeChild(input);
  });

  it("DOES intercept Ctrl+Z from a range slider or checkbox — they have no text to undo", () => {
    // Group S review finding 5. The guard used to be "any INPUT", which meant a
    // native <input type="range"> — which keeps focus after a click-drag — ate
    // Ctrl+Z. The Data Filter had just become undoable and the obvious way to
    // reach it silently did nothing. A text input stays excluded (tested above),
    // because there the browser's own field undo is the right behaviour.
    for (const type of ["range", "checkbox"]) {
      useApp.setState({ datasets: [], history: [], future: [] });
      renderHook(() => useHistoryCommands());
      act(() => {
        useApp.getState().addDataset({ id: "d1", name: "a", data: raw });
      });
      expect(useApp.getState().datasets).toHaveLength(1);

      const el = document.createElement("input");
      el.type = type;
      document.body.appendChild(el);
      el.focus();
      act(() => press("z", { ctrl: true }, el));

      // Intercepted: undo ran, so the dataset is gone.
      expect(useApp.getState().datasets).toHaveLength(0);
      document.body.removeChild(el);
    }
  });

  it.each(["textarea", "select", "div"])("a zoom is not undone by Ctrl+Z typed in a %s", (tag) => {
    renderHook(() => useHistoryCommands());
    act(() => useApp.getState().recordView({ xLim: null, yLim: null }, { xLim: [1, 2], yLim: [3, 4] }));
    const field = document.createElement(tag);
    if (tag === "div") Object.defineProperty(field, "isContentEditable", { value: true }); // jsdom has none
    document.body.appendChild(field);
    act(() => press("z", { ctrl: true }, field));
    expect(useApp.getState().xLim).toEqual([1, 2]);
    field.remove();
    act(() => press("z", { ctrl: true }));
    expect(useApp.getState().xLim).toBeNull();
  });

  it("leaves alone a key that a tool window with its own undo has claimed", () => {
    renderHook(() => useHistoryCommands());
    act(() => useApp.getState().addDataset({ id: "d1", name: "a", data: raw }));
    const tool = document.createElement("button");
    tool.addEventListener("keydown", (e) => e.preventDefault());
    document.body.appendChild(tool);
    act(() => press("z", { ctrl: true }, tool));
    expect(useApp.getState().datasets).toHaveLength(1);
    tool.remove();
  });

  it("works from a window of its own (pop-out), text fields there included", () => {
    const frame = document.createElement("iframe");
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    const off = trackDocument(doc);
    renderHook(() => useHistoryCommands());
    act(() => useApp.getState().recordView({ xLim: null, yLim: null }, { xLim: [1, 2], yLim: [3, 4] }));
    const key = (on: Element) => act(() => void on.dispatchEvent(new (doc.defaultView as unknown as typeof globalThis).KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true })));
    const input = doc.body.appendChild(doc.createElement("input"));
    key(input);
    expect(useApp.getState().xLim).toEqual([1, 2]);
    key(doc.body);
    expect(useApp.getState().xLim).toBeNull();
    off();
    frame.remove();
  });

  it("the menu entries name a zoom, and turn on for one", () => {
    renderHook(() => useHistoryCommands());
    expect(action("history-undo").disabled).toBe(true);
    act(() => useApp.getState().recordView({ xLim: [0, 9], yLim: null }, { xLim: [1, 2], yLim: null }));
    expect(action("history-undo")).toMatchObject({ label: "Undo zoom", disabled: false });
    act(() => action("history-undo").run());
    expect(action("history-redo")).toMatchObject({ label: "Redo zoom", disabled: false });
  });

  it("removes its keydown listener on unmount", () => {
    const { unmount } = renderHook(() => useHistoryCommands());
    act(() => {
      useApp.getState().addDataset({ id: "d1", name: "a", data: raw });
    });
    unmount();
    act(() => press("z", { ctrl: true }));
    expect(useApp.getState().datasets).toHaveLength(1); // no undo — listener is gone
  });
});
