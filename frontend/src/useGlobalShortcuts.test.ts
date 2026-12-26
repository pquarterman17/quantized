// GUI_INTERACTION #9 (active-tool feedback + universal Esc-cancel): the
// centralized Escape composition in useGlobalShortcuts — cancel a live
// gesture first (lib/gestureCancel), then an idle-armed qfit gadget, and
// only then revert the active plot tool to Pointer (unless Preferences ▸
// Interaction ▸ "Persistent plot tool" is on, or the user is typing in a
// field). Same renderHook/fireEvent convention as useShapeDraw.test.ts;
// jsdom can't drive a real uPlot drag, so a live gesture is simulated by
// registering a canceller directly through lib/gestureCancel, exactly as
// the uPlot plugins do at mousedown.

import { fireEvent, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setActiveGestureCancel } from "./lib/gestureCancel";
import { pressEscape } from "./test/pressEscape";
import { saveInteractionPrefs } from "./store/prefs";
import { useApp } from "./store/useApp";
import { useGlobalShortcuts } from "./useGlobalShortcuts";

beforeEach(() => {
  localStorage.removeItem("qz.interactionPrefs");
  setActiveGestureCancel(null);
  useApp.setState({
    plotTool: "fwhm",
    qfitRoi: null,
    gadgetCursors: null,
    datasets: [],
    confirmRemove: false,
  });
});

describe("useGlobalShortcuts — Esc: live gesture wins first", () => {
  it("cancels a registered gesture instead of reverting the tool", async () => {
    const cancel = vi.fn();
    setActiveGestureCancel(cancel);
    renderHook(() => useGlobalShortcuts());
    await pressEscape();
    expect(cancel).toHaveBeenCalledOnce();
    // The gesture-cancel consumed this Escape — the tool that was mid-drag
    // stays armed so the user can immediately retry.
    expect(useApp.getState().plotTool).toBe("fwhm");
  });

  it("clears the registration so a second Escape falls through to the next tier", async () => {
    const cancel = vi.fn();
    setActiveGestureCancel(cancel);
    renderHook(() => useGlobalShortcuts());
    await pressEscape();
    await pressEscape();
    expect(cancel).toHaveBeenCalledOnce(); // not called again
    expect(useApp.getState().plotTool).toBe("pointer"); // 2nd Esc reverted
  });
});

describe("useGlobalShortcuts — Esc: a claimed key is not double-handled (review NIT 9)", () => {
  it("leaves a live gesture alone when a closer handler already claimed the Escape", async () => {
    // Round 1's `stopPropagation()` hid this: an Escape a component had
    // already consumed reached the window listener anyway and ALSO cancelled
    // the gesture behind it — two handlers, one key press.
    const cancel = vi.fn();
    setActiveGestureCancel(cancel);
    renderHook(() => useGlobalShortcuts());
    const claimer = (e: KeyboardEvent) => {
      if (e.key === "Escape") e.preventDefault();
    };
    window.addEventListener("keydown", claimer, true);
    try {
      await pressEscape();
      expect(cancel).not.toHaveBeenCalled();
      expect(useApp.getState().plotTool).toBe("fwhm");
    } finally {
      window.removeEventListener("keydown", claimer, true);
    }
  });
});

describe("useGlobalShortcuts — Esc: idle-armed qfit gadget", () => {
  it("clears a committed roi with no drag in progress (no tool revert yet)", async () => {
    useApp.setState({ plotTool: "qfit", qfitRoi: [1, 2] });
    renderHook(() => useGlobalShortcuts());
    await pressEscape();
    expect(useApp.getState().qfitRoi).toBeNull();
    expect(useApp.getState().plotTool).toBe("qfit"); // stays armed for a retry
  });

  it("clears committed cursors the same way", async () => {
    useApp.setState({ plotTool: "qfit", gadgetCursors: [1, 3] });
    renderHook(() => useGlobalShortcuts());
    await pressEscape();
    expect(useApp.getState().gadgetCursors).toBeNull();
  });
});

describe("useGlobalShortcuts — Esc: no gesture in progress reverts to Pointer", () => {
  it("reverts a non-pointer tool to pointer", async () => {
    useApp.setState({ plotTool: "measure" });
    renderHook(() => useGlobalShortcuts());
    await pressEscape();
    expect(useApp.getState().plotTool).toBe("pointer");
  });

  it("is a no-op when already on pointer", async () => {
    useApp.setState({ plotTool: "pointer" });
    renderHook(() => useGlobalShortcuts());
    await pressEscape();
    expect(useApp.getState().plotTool).toBe("pointer");
  });

  it("does not revert while typing in a field", async () => {
    useApp.setState({ plotTool: "stats" });
    renderHook(() => useGlobalShortcuts());
    const input = document.createElement("input");
    document.body.appendChild(input);
    await pressEscape(input);
    expect(useApp.getState().plotTool).toBe("stats");
    document.body.removeChild(input);
  });
});

describe("useGlobalShortcuts — persistentTool preference", () => {
  it("keeps the tool armed on Esc when set", async () => {
    saveInteractionPrefs({ persistentTool: true });
    useApp.setState({ plotTool: "integ" });
    renderHook(() => useGlobalShortcuts());
    await pressEscape();
    expect(useApp.getState().plotTool).toBe("integ");
  });

  it("still cancels a live gesture when set (only the tool-revert is skipped)", async () => {
    saveInteractionPrefs({ persistentTool: true });
    const cancel = vi.fn();
    setActiveGestureCancel(cancel);
    useApp.setState({ plotTool: "integ" });
    renderHook(() => useGlobalShortcuts());
    await pressEscape();
    expect(cancel).toHaveBeenCalledOnce();
    expect(useApp.getState().plotTool).toBe("integ");
  });

  it("defaults OFF — a fresh install still reverts to pointer", async () => {
    useApp.setState({ plotTool: "select" });
    renderHook(() => useGlobalShortcuts());
    await pressEscape();
    expect(useApp.getState().plotTool).toBe("pointer");
  });
});

// Reported from a real session: "trouble hitting delete of the box and I
// ended up deleting the dataset". This window listener fires on the way out
// of every element handler, and `preventDefault()` does not stop propagation
// — so a component that deleted its own focused object (map ROI box, cut
// ruler, worksheet block, Figure Page slot: all four preventDefault) had the
// same keystroke continue on to here and remove the DATASET too. With
// `confirmRemove` false by default there was no prompt, and `mapRoi` is
// excluded from undo, so nothing to undo either.
describe("useGlobalShortcuts — Delete does not steal a consumed keystroke", () => {
  const withDataset = () =>
    useApp.setState({
      datasets: [{ id: "d1", name: "scan.dat", data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} } }],
      activeId: "d1",
      selectedIds: ["d1"],
      confirmRemove: false,
    });

  it("removes the selected dataset when nothing else handled the key", async () => {
    withDataset();
    renderHook(() => useGlobalShortcuts());
    fireEvent.keyDown(libraryRow(), { key: "Delete" });
    await vi.waitFor(() => expect(useApp.getState().datasets).toHaveLength(0)); // the resolver is a lazy chunk
  });

  it.each([
    { key: "Delete", ctrlKey: true },
    { key: "Delete", metaKey: true },
    { key: "Backspace", altKey: true },
    { key: "Backspace", ctrlKey: true, altKey: true },
  ])("a modified key (%o) that is not the repeat chord never removes the dataset", (init) => {
    withDataset();
    renderHook(() => useGlobalShortcuts());
    fireEvent.keyDown(window, init);
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  // UX-022: the key removes datasets only from the Library.
  it("removes nothing from the page body, and says why", async () => {
    withDataset();
    renderHook(() => useGlobalShortcuts());
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(document.body, { key: "Delete" });
    await vi.waitFor(() => expect(useApp.getState().status).toMatch(/nothing was removed/));
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  /** A focused Library row, where Delete does act (so the cases below prove something). */
  const libraryRow = () => {
    document.querySelector(".qzk-library")?.remove();
    document.body.insertAdjacentHTML("beforeend", '<div class="qzk-library"><div tabindex="0">row</div></div>');
    const row = document.querySelector<HTMLElement>(".qzk-library > div")!;
    row.focus();
    return row;
  };

  /** Dispatch Delete from an element whose own handler consumes it — the real
   *  shape of the bug: the keystroke arrives at this window listener already
   *  `defaultPrevented`, because `preventDefault()` never stops propagation.
   *  (`defaultPrevented` is read-only, so it cannot be faked via event init.) */
  const consumedKeyDown = (key: string) => {
    const inner = document.createElement("div");
    libraryRow().parentElement!.appendChild(inner);
    const consume = (e: KeyboardEvent) => {
      if (e.key === key) e.preventDefault();
    };
    inner.addEventListener("keydown", consume);
    fireEvent.keyDown(inner, { key, bubbles: true, cancelable: true });
    inner.removeEventListener("keydown", consume);
    inner.remove();
  };

  it("leaves the dataset alone when a closer handler already preventDefaulted", () => {
    withDataset();
    renderHook(() => useGlobalShortcuts());
    consumedKeyDown("Delete");
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("applies to Backspace too — the key that also triggers browser Back", () => {
    withDataset();
    renderHook(() => useGlobalShortcuts());
    consumedKeyDown("Backspace");
    expect(useApp.getState().datasets).toHaveLength(1);
  });
});

// P1.2 box 1: Ctrl/Cmd+S is the "Save" quick-save binding.
describe("useGlobalShortcuts — Ctrl/Cmd+S (P1.2 box 1)", () => {
  it("calls saveWorkspace and prevents the browser Save dialog", () => {
    const saveWorkspace = vi.fn();
    useApp.setState({ saveWorkspace });
    renderHook(() => useGlobalShortcuts());
    const e = fireEvent.keyDown(window, { key: "s", ctrlKey: true, cancelable: true });
    expect(saveWorkspace).toHaveBeenCalledOnce();
    expect(e).toBe(false); // fireEvent returns false when preventDefault() ran
  });

  it("a held Ctrl+S (key repeat) saves once and still blocks the browser's Save dialog", () => {
    const saveWorkspace = vi.fn();
    useApp.setState({ saveWorkspace });
    renderHook(() => useGlobalShortcuts());
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    const e = fireEvent.keyDown(window, { key: "s", ctrlKey: true, repeat: true, cancelable: true });
    expect(saveWorkspace).toHaveBeenCalledOnce();
    expect(e).toBe(false);
  });

  it("Ctrl+Shift+S is Save As: always prompts, never the quick save", () => {
    const saveWorkspace = vi.fn();
    const saveWorkspaceToFile = vi.fn();
    useApp.setState({ saveWorkspace, saveWorkspaceToFile });
    renderHook(() => useGlobalShortcuts());
    const e = fireEvent.keyDown(window, { key: "S", ctrlKey: true, shiftKey: true, cancelable: true });
    expect(saveWorkspaceToFile).toHaveBeenCalledOnce();
    expect(saveWorkspace).not.toHaveBeenCalled();
    expect(e).toBe(false);
  });

  it("works with the Meta key too (macOS ⌘S)", () => {
    const saveWorkspace = vi.fn();
    useApp.setState({ saveWorkspace });
    renderHook(() => useGlobalShortcuts());
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    expect(saveWorkspace).toHaveBeenCalledOnce();
  });
});

// Plot audit round 3: a box zoom now commits the secondary y range too, so
// "A" (reset view) has to clear it with x and y or the right axis stays zoomed.
describe("useGlobalShortcuts — A resets the view", () => {
  it("clears a zoomed secondary y range with x and y", () => {
    useApp.setState({ xLim: [1, 2], yLim: [3, 4], y2Lim: [5, 6], viewHistory: [], viewFuture: [] });
    renderHook(() => useGlobalShortcuts());
    fireEvent.keyDown(window, { key: "a" });
    expect(useApp.getState()).toMatchObject({ xLim: null, yLim: null, y2Lim: null });
    useApp.getState().backView();
    expect(useApp.getState().y2Lim).toEqual([5, 6]);
  });

  it("resets a view zoomed on y2 alone", () => {
    useApp.setState({ xLim: null, yLim: null, y2Lim: [5, 6] });
    renderHook(() => useGlobalShortcuts());
    fireEvent.keyDown(window, { key: "a" });
    expect(useApp.getState().y2Lim).toBeNull();
  });
});

// Worksheet audit #4: Ctrl+V in the worksheet pasted into the cells AND made a
// new dataset ("pasted data 2"), because this window listener ignored that the
// worksheet had already consumed the key. It honours preventDefault now.
describe("useGlobalShortcuts — Ctrl+V defers to a closer paste", () => {
  it("a consumed Ctrl+V does not also paste a new dataset; an unclaimed one still does", () => {
    const paste = vi.fn(() => Promise.resolve());
    useApp.setState({ pasteDataFromClipboard: paste });
    renderHook(() => useGlobalShortcuts());
    const grid = document.createElement("div");
    document.body.appendChild(grid);
    grid.addEventListener("keydown", (e) => e.preventDefault());
    grid.dispatchEvent(new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(paste).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    expect(paste).toHaveBeenCalledOnce();
    grid.remove();
  });
});
